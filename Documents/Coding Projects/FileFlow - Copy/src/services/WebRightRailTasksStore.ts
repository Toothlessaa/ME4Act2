import AsyncStorage from '@react-native-async-storage/async-storage';

export type RightRailTask = {
  id: string;
  title: string;
  done: boolean;
  createdAt: string;
  dueDateKey: string;
};

const TASKS_STORAGE_KEY = '@fileflow_web_tasks';
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

type MaybeLegacyTask = {
  id: string;
  title: string;
  done: boolean;
  createdAt: string;
  dueDateKey?: string;
};

const normalizeEmail = (value?: string | null): string => (value || '').trim().toLowerCase();

const buildScopedStorageKey = (email?: string | null): string => {
  const normalizedEmail = normalizeEmail(email);
  return normalizedEmail ? `${TASKS_STORAGE_KEY}:${normalizedEmail}` : TASKS_STORAGE_KEY;
};

export const toDateKey = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const parseDateKey = (value: string): Date | null => {
  const normalized = value.trim();
  const match = DATE_KEY_PATTERN.exec(normalized);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }

  const parsed = new Date(year, month - 1, day);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
};

export const isValidDateKey = (value: string): boolean => parseDateKey(value) !== null;

const isValidStoredTask = (value: unknown): value is MaybeLegacyTask => {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<MaybeLegacyTask>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.done === 'boolean' &&
    typeof candidate.createdAt === 'string' &&
    (typeof candidate.dueDateKey === 'undefined' || typeof candidate.dueDateKey === 'string')
  );
};

const normalizeCreatedAt = (value: string): string => {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }

  return parsed.toISOString();
};

const normalizeDueDateKey = (candidateDueDateKey: string | undefined, createdAt: string): string => {
  if (candidateDueDateKey && isValidDateKey(candidateDueDateKey)) {
    return candidateDueDateKey;
  }

  const createdAtDate = new Date(createdAt);
  if (!Number.isNaN(createdAtDate.getTime())) {
    return toDateKey(createdAtDate);
  }

  return toDateKey(new Date());
};

const parseStoredTasks = (rawValue: string | null): RightRailTask[] => {
  if (!rawValue) {
    return [];
  }

  try {
    const parsed = JSON.parse(rawValue);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter(isValidStoredTask)
      .map((entry) => {
        const normalizedCreatedAt = normalizeCreatedAt(entry.createdAt);
        return {
          id: entry.id,
          title: entry.title.trim(),
          done: entry.done,
          createdAt: normalizedCreatedAt,
          dueDateKey: normalizeDueDateKey(entry.dueDateKey, normalizedCreatedAt),
        };
      })
      .filter((entry) => entry.title.length > 0);
  } catch {
    return [];
  }
};

export async function getRightRailTasks(email?: string | null): Promise<RightRailTask[]> {
  try {
    const storedValue = await AsyncStorage.getItem(buildScopedStorageKey(email));
    return parseStoredTasks(storedValue);
  } catch {
    return [];
  }
}

export async function setRightRailTasks(tasks: RightRailTask[], email?: string | null): Promise<void> {
  await AsyncStorage.setItem(buildScopedStorageKey(email), JSON.stringify(tasks));
}
