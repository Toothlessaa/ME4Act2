import AsyncStorage from '@react-native-async-storage/async-storage';

const AUTH_SESSION_KEY = '@fileflow_auth_session';
const RESET_EMAIL_KEY = '@fileflow_reset_email';

export type StoredAuthSession = {
  accessToken: string;
  expiresAt: string;
  userEmail: string;
};

function normalizeEmail(value?: string | null): string {
  return (value || '').trim().toLowerCase();
}

export async function getStoredAuthSession(): Promise<StoredAuthSession | null> {
  try {
    const raw = await AsyncStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.expiresAt !== 'string' ||
      typeof parsed.userEmail !== 'string'
    ) {
      return null;
    }

    return {
      accessToken: parsed.accessToken,
      expiresAt: parsed.expiresAt,
      userEmail: normalizeEmail(parsed.userEmail),
    };
  } catch {
    return null;
  }
}

export async function saveStoredAuthSession(session: StoredAuthSession): Promise<void> {
  await AsyncStorage.setItem(
    AUTH_SESSION_KEY,
    JSON.stringify({
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      userEmail: normalizeEmail(session.userEmail),
    })
  );
}

export async function clearStoredAuthSession(): Promise<void> {
  await AsyncStorage.removeItem(AUTH_SESSION_KEY);
}

export async function getStoredAccessToken(): Promise<string | null> {
  const session = await getStoredAuthSession();
  return session?.accessToken || null;
}

export async function setStoredResetPasswordEmail(email: string): Promise<void> {
  await AsyncStorage.setItem(RESET_EMAIL_KEY, normalizeEmail(email));
}

export async function getStoredResetPasswordEmail(): Promise<string | null> {
  try {
    const email = await AsyncStorage.getItem(RESET_EMAIL_KEY);
    return normalizeEmail(email);
  } catch {
    return null;
  }
}

export async function clearStoredResetPasswordEmail(): Promise<void> {
  await AsyncStorage.removeItem(RESET_EMAIL_KEY);
}
