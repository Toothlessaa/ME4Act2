import { API_BASE_URL } from '../config/mockServer';
import type { DbUserRecord } from '@/types/api';
import type { ChangePasswordData, UpdateProfileData } from '@/types/auth';

export type AuthApiResponse = {
  accessToken: string;
  expiresAt: string;
  user: DbUserRecord;
};

function buildUrl(path: string): string {
  return `${API_BASE_URL.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

async function readPayload(response: Response): Promise<any> {
  const text = await response.text();
  if (!text.trim()) {
    return null;
  }

  try {
    return JSON.parse(text) as any;
  } catch {
    return { message: text };
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {});
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(buildUrl(path), {
    ...init,
    headers,
  });

  const payload = await readPayload(response);
  if (!response.ok) {
    throw new Error(payload?.message || `Request failed (${response.status}).`);
  }

  return payload as T;
}

export function signInRequest(email: string, password: string): Promise<AuthApiResponse> {
  return request<AuthApiResponse>('/api/auth/sign-in', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function signUpRequest(name: string, email: string, password: string): Promise<AuthApiResponse> {
  return request<AuthApiResponse>('/api/auth/sign-up', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  });
}

export function refreshTokenRequest(accessToken: string): Promise<AuthApiResponse> {
  return request<AuthApiResponse>('/api/auth/refresh-token', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
}

export function getCurrentUserRequest(accessToken: string): Promise<DbUserRecord> {
  return request<DbUserRecord>('/api/auth/me', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
}

export function updateProfileRequest(
  accessToken: string,
  updates: UpdateProfileData
): Promise<DbUserRecord> {
  return request<DbUserRecord>('/api/auth/profile', {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(updates),
  });
}

export function requestPasswordResetRequest(email: string): Promise<{ message: string; resetToken?: string }> {
  return request<{ message: string; resetToken?: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function resetPasswordRequest(email: string, token: string, newPassword: string): Promise<{ message: string }> {
  return request<{ message: string }>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, token, newPassword }),
  });
}

export function signOutRequest(accessToken: string): Promise<{ message: string }> {
  return request<{ message: string }>('/api/auth/sign-out', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
}

export function changePasswordRequest(accessToken: string, data: ChangePasswordData): Promise<{ message: string }> {
  return request<{ message: string }>('/api/auth/change-password', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      currentPassword: data.currentPassword,
      newPassword: data.newPassword,
    }),
  });
}
