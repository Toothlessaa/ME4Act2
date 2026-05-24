import { API_BASE_URL } from './mockServer';
import { clearStoredAuthSession, getStoredAuthSession, saveStoredAuthSession } from '../services/AuthSession';

const ACCOUNT_SUSPENDED_MESSAGE = 'This account has been suspended. Contact an administrator.';
const SUSPENSION_STATUS_CACHE_TTL_MS = 1500;
const SESSION_REFRESH_BUFFER_MS = 30 * 1000;

type SuspensionStatusCache = {
  email: string;
  suspended: boolean;
  checkedAt: number;
};

let suspensionStatusCache: SuspensionStatusCache | null = null;
let refreshPromise: Promise<string | null> | null = null;

function normalizePath(path: string): string {
  const trimmed = String(path || '').trim();
  if (!trimmed) {
    return '/';
  }

  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function createJsonResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

function isMutatingMethod(method: string): boolean {
  return method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE';
}

function isSuspendedAtValue(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function buildUrl(path: string): string {
  return `${API_BASE_URL.replace(/\/$/, '')}${normalizePath(path)}`;
}

async function refreshAccessToken(currentToken: string): Promise<string | null> {
  if (!currentToken) {
    return null;
  }

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(buildUrl('/api/auth/refresh-token'), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${currentToken}`,
          },
        });

        if (!response.ok) {
          await clearStoredAuthSession();
          return null;
        }

        const payload = (await response.json()) as {
          accessToken?: string;
          expiresAt?: string;
          user?: { email?: string };
        };

        if (!payload.accessToken || !payload.expiresAt || !payload.user?.email) {
          await clearStoredAuthSession();
          return null;
        }

        await saveStoredAuthSession({
          accessToken: payload.accessToken,
          expiresAt: payload.expiresAt,
          userEmail: payload.user.email,
        });

        return payload.accessToken;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

async function getSessionAccessContext(): Promise<{ accessToken: string | null; userEmail: string | null }> {
  const storedSession = await getStoredAuthSession();
  if (!storedSession?.accessToken) {
    return {
      accessToken: null,
      userEmail: null,
    };
  }

  const expiresAtMs = new Date(storedSession.expiresAt).getTime();
  if (Number.isFinite(expiresAtMs) && expiresAtMs - Date.now() <= SESSION_REFRESH_BUFFER_MS) {
    const refreshedAccessToken = await refreshAccessToken(storedSession.accessToken);
    const refreshedSession = await getStoredAuthSession();
    return {
      accessToken: refreshedAccessToken,
      userEmail: refreshedSession?.userEmail || null,
    };
  }

  return {
    accessToken: storedSession.accessToken,
    userEmail: storedSession.userEmail,
  };
}

async function isSuspendedAccount(email: string, accessToken: string): Promise<boolean> {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    return false;
  }

  const now = Date.now();
  if (
    suspensionStatusCache &&
    suspensionStatusCache.email === normalizedEmail &&
    now - suspensionStatusCache.checkedAt < SUSPENSION_STATUS_CACHE_TTL_MS
  ) {
    return suspensionStatusCache.suspended;
  }

  try {
    const response = await fetch(buildUrl(`/users?email=${encodeURIComponent(normalizedEmail)}`), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      return false;
    }

    const payload = (await response.json()) as Array<{ suspendedAt?: unknown }>;
    const suspended = isSuspendedAtValue(payload[0]?.suspendedAt);
    suspensionStatusCache = {
      email: normalizedEmail,
      suspended,
      checkedAt: now,
    };

    return suspended;
  } catch {
    return false;
  }
}

export async function dataFetch(path: string, init?: RequestInit): Promise<Response> {
  const normalizedPath = normalizePath(path);
  const method = (init?.method || 'GET').toUpperCase();

  const { accessToken, userEmail } = await getSessionAccessContext();
  if (!accessToken) {
    return createJsonResponse({ message: 'Authentication required. Sign in to continue.' }, 401);
  }

  if (isMutatingMethod(method) && userEmail) {
    const suspended = await isSuspendedAccount(userEmail, accessToken);
    if (suspended) {
      return createJsonResponse({ message: ACCOUNT_SUSPENDED_MESSAGE }, 403);
    }
  }

  const headers = new Headers(init?.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(buildUrl(normalizedPath), {
    ...init,
    method,
    headers,
  });

  if (response.status === 401) {
    await clearStoredAuthSession();
  }

  return response;
}
