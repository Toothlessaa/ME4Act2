import { API_BASE_URL } from '../config/mockServer';
import { getStoredAccessToken } from './AuthSession';

export function getPdfSigningApiBaseUrl(): string {
  const configured = (process.env.EXPO_PUBLIC_PDF_SIGNING_API_URL || '').trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }

  return API_BASE_URL.replace(/\/$/, '');
}

export async function getPdfSigningHeaders(): Promise<Record<string, string>> {
  const configuredBearerToken = (process.env.EXPO_PUBLIC_PDF_SIGNING_BEARER_TOKEN || '').trim();
  if (configuredBearerToken) {
    return {
      Authorization: `Bearer ${configuredBearerToken}`,
    };
  }

  const accessToken = await getStoredAccessToken();
  if (accessToken) {
    return {
      Authorization: `Bearer ${accessToken}`,
    };
  }

  return {};
}
