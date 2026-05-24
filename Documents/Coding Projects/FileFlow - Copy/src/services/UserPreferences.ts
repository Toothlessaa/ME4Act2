import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OrgViewMode } from '@/types/auth';

export type DesktopStartupDriveView = 'home' | 'drive';

const DESKTOP_STARTUP_DRIVE_VIEW_KEY = '@fileflow_desktop_startup_drive_view';
const ACTIVE_ORG_VIEW_KEY = '@fileflow_active_org_view';

const normalizeEmail = (value?: string | null): string => (value || '').trim().toLowerCase();

const buildScopedKey = (email?: string | null): string => {
  const normalizedEmail = normalizeEmail(email);
  return normalizedEmail
    ? `${DESKTOP_STARTUP_DRIVE_VIEW_KEY}:${normalizedEmail}`
    : DESKTOP_STARTUP_DRIVE_VIEW_KEY;
};

const buildOrgViewScopedKey = (email?: string | null): string => {
  const normalizedEmail = normalizeEmail(email);
  return normalizedEmail ? `${ACTIVE_ORG_VIEW_KEY}:${normalizedEmail}` : ACTIVE_ORG_VIEW_KEY;
};

const isDesktopStartupDriveView = (value: unknown): value is DesktopStartupDriveView => {
  return value === 'home' || value === 'drive';
};

const isOrgViewMode = (value: unknown): value is OrgViewMode => {
  return value === 'admin' || value === 'dept_head' || value === 'employee';
};

export async function getDesktopStartupDriveViewPreference(
  email?: string | null
): Promise<DesktopStartupDriveView> {
  try {
    const storedValue = await AsyncStorage.getItem(buildScopedKey(email));
    if (isDesktopStartupDriveView(storedValue)) {
      return storedValue;
    }
  } catch {
    // Ignore storage read failures and fall back to default.
  }

  return 'drive';
}

export async function setDesktopStartupDriveViewPreference(
  view: DesktopStartupDriveView,
  email?: string | null
): Promise<void> {
  await AsyncStorage.setItem(buildScopedKey(email), view);
}

export async function getActiveOrgViewPreference(email?: string | null): Promise<OrgViewMode | null> {
  try {
    const storedValue = await AsyncStorage.getItem(buildOrgViewScopedKey(email));
    if (isOrgViewMode(storedValue)) {
      return storedValue;
    }
  } catch {
    // Ignore storage read failures and fall back to null.
  }

  return null;
}

export async function setActiveOrgViewPreference(
  view: OrgViewMode,
  email?: string | null
): Promise<void> {
  await AsyncStorage.setItem(buildOrgViewScopedKey(email), view);
}
