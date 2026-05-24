import Constants from 'expo-constants';
import { NativeModules, Platform } from 'react-native';

const DEFAULT_CURRENT_USER = 'me@fileflow.com';
let currentUser = DEFAULT_CURRENT_USER;

function getDevServerHost(): string | null {
  const fromExpoConfig = (Constants.expoConfig?.hostUri || '').split(':')[0];
  if (fromExpoConfig) {
    return fromExpoConfig;
  }

  const sourceCode = NativeModules?.SourceCode as { scriptURL?: string } | undefined;
  const scriptURL = sourceCode?.scriptURL;
  if (typeof scriptURL === 'string') {
    const match = scriptURL.match(/^https?:\/\/([^/:]+)/);
    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

function getDefaultApiUrl(): string {
  const devServerHost = getDevServerHost();

  if (devServerHost && devServerHost !== 'localhost' && devServerHost !== '127.0.0.1') {
    return `http://${devServerHost}:5184`;
  }

  return Platform.OS === 'android' ? 'http://10.0.2.2:5184' : 'http://localhost:5184';
}

export const API_BASE_URL =
  (process.env.EXPO_PUBLIC_API_URL || getDefaultApiUrl()).replace(/\/$/, '');

export function getCurrentUser(): string {
  return currentUser;
}

export function setCurrentUser(email: string | null | undefined): void {
  currentUser = (email || DEFAULT_CURRENT_USER).trim().toLowerCase();
}

export { DEFAULT_CURRENT_USER };
