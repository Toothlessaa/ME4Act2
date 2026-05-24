const PASSWORD_HASH_PREFIX = 'ffp1';
const RESET_TOKEN_HASH_PREFIX = 'ffrt1';

const HASH_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function hashValue(value: string): string {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return Math.abs(hash >>> 0).toString(36);
}

function randomString(length: number): string {
  const safeLength = Math.max(1, Math.floor(length));
  const bytes = new Uint8Array(safeLength);

  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < safeLength; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  let output = '';
  for (let index = 0; index < safeLength; index += 1) {
    output += HASH_ALPHABET[bytes[index] % HASH_ALPHABET.length];
  }

  return output;
}

function parsePasswordHash(value: string): { salt: string; digest: string } | null {
  const trimmed = value.trim();
  const [prefix, salt, digest] = trimmed.split('$');

  if (prefix !== PASSWORD_HASH_PREFIX || !salt || !digest) {
    return null;
  }

  return { salt, digest };
}

export function createPasswordHash(password: string): string {
  const normalizedPassword = password || '';
  const salt = randomString(24);
  const digest = hashValue(`${salt}:${normalizedPassword}`);
  return `${PASSWORD_HASH_PREFIX}$${salt}$${digest}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parsed = parsePasswordHash(storedHash);
  if (!parsed) {
    return false;
  }

  const digest = hashValue(`${parsed.salt}:${password || ''}`);
  return digest === parsed.digest;
}

export function isPasswordHash(value: unknown): value is string {
  return typeof value === 'string' && parsePasswordHash(value) !== null;
}

export function isStrongPassword(password: string): boolean {
  return password.length >= 8 && /\d/.test(password);
}

export function generateResetToken(length: number = 48): string {
  return randomString(length);
}

export function hashResetToken(token: string): string {
  return `${RESET_TOKEN_HASH_PREFIX}$${hashValue(token.trim())}`;
}

export function verifyResetToken(token: string, storedHash: string): boolean {
  if (typeof storedHash !== 'string' || !storedHash.startsWith(`${RESET_TOKEN_HASH_PREFIX}$`)) {
    return false;
  }

  return hashResetToken(token) === storedHash;
}
