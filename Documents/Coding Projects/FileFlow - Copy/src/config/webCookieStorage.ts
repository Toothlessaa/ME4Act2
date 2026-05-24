const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

function getDocumentCookie(): string {
  const webDocument = (globalThis as { document?: Document }).document;
  return webDocument?.cookie || '';
}

function readCookieValue(key: string): string | null {
  const encodedKey = encodeURIComponent(key);
  const allCookies = getDocumentCookie();
  if (!allCookies) {
    return null;
  }

  const cookieParts = allCookies.split(';');

  for (const cookiePart of cookieParts) {
    const trimmedPart = cookiePart.trim();
    if (!trimmedPart) {
      continue;
    }

    const separatorIndex = trimmedPart.indexOf('=');
    if (separatorIndex < 0) {
      continue;
    }

    const name = trimmedPart.slice(0, separatorIndex);
    if (name !== encodedKey) {
      continue;
    }

    const rawValue = trimmedPart.slice(separatorIndex + 1);

    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}

function writeCookieValue(key: string, value: string, maxAgeSeconds: number): void {
  const webDocument = (globalThis as { document?: Document }).document;
  if (!webDocument) {
    return;
  }

  const encodedKey = encodeURIComponent(key);
  const encodedValue = encodeURIComponent(value);
  const protocol = (globalThis as { location?: Location }).location?.protocol;
  const secureFlag = protocol === 'https:' ? '; Secure' : '';

  webDocument.cookie = `${encodedKey}=${encodedValue}; Path=/; Max-Age=${Math.max(
    0,
    Math.floor(maxAgeSeconds)
  )}; SameSite=Lax${secureFlag}`;
}

export function canUseDocumentCookies(): boolean {
  const webDocument = (globalThis as { document?: Document }).document;
  return typeof webDocument?.cookie === 'string';
}

export const webCookieStorage: {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
} = {
  getItem(key: string): string | null {
    return readCookieValue(key);
  },
  setItem(key: string, value: string): void {
    writeCookieValue(key, value, ONE_YEAR_IN_SECONDS);
  },
  removeItem(key: string): void {
    writeCookieValue(key, '', 0);
  },
};
