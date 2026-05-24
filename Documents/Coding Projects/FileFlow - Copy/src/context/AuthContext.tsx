import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import {
  changePasswordRequest,
  getCurrentUserRequest,
  refreshTokenRequest,
  requestPasswordResetRequest,
  resetPasswordRequest,
  signInRequest,
  signOutRequest,
  signUpRequest,
  updateProfileRequest,
  type AuthApiResponse,
} from '../api/authApi';
import { dataFetch } from '../config/dataApi';
import { DEFAULT_CURRENT_USER, setCurrentUser } from '../config/mockServer';
import {
  clearStoredAuthSession,
  clearStoredResetPasswordEmail,
  getStoredAccessToken,
  getStoredAuthSession,
  getStoredResetPasswordEmail,
  saveStoredAuthSession,
  setStoredResetPasswordEmail,
} from '../services/AuthSession';
import {
  getActiveOrgViewPreference,
  setActiveOrgViewPreference,
} from '../services/UserPreferences';
import { isStrongPassword } from '../services/AuthSecurity';
import {
  isAdminRole,
  normalizeDelegatedBoolean,
  normalizeDeptHeadAccessMode,
  normalizeOrgRole as normalizeOrgRoleValue,
  normalizeSystemRole,
} from '../services/rbac';
import type {
  AuthContextType,
  AuthProviderProps,
  ChangePasswordData,
  DbUser,
  DeptHeadAccessMode,
  OrgViewMode,
  UpdateProfileData,
  User,
  UserRole,
} from '@/types/auth';
import type { DbUserRecord } from '@/types/api';
import type { OrgRole } from '@/types/qr';

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const PROFILE_SYNC_INTERVAL_MS = 3000;
const TOKEN_REFRESH_BUFFER_MS = 30 * 1000;

function mapApiAuthError(message: string): string {
  const normalized = String(message || '').toLowerCase();

  if (normalized.includes('invalid email or password')) {
    return 'Invalid email or password.';
  }

  if (normalized.includes('already exists')) {
    return 'Email already exists. Please sign in.';
  }

  if (normalized.includes('password')) {
    return message || 'Password does not meet the required rules.';
  }

  if (normalized.includes('suspended')) {
    return 'This account has been suspended. Contact an administrator.';
  }

  return message || 'Authentication failed. Please try again.';
}

function resolveNameFromEmail(email: string): string {
  return email.trim().toLowerCase().split('@')[0] || 'User';
}

function isSuspended(record: Pick<DbUser, 'suspendedAt'>): boolean {
  return typeof record.suspendedAt === 'string' && record.suspendedAt.trim().length > 0;
}

export type { UserRole };

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [activeOrgView, setActiveOrgViewState] = useState<OrgViewMode>('employee');
  const [isLoading, setIsLoading] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);

  const normalizeEmail = (value: string): string => value.trim().toLowerCase();
  const normalizeRole = (value: unknown, orgRoleValue?: unknown): UserRole =>
    normalizeSystemRole({ role: value, orgRole: orgRoleValue });
  const normalizeOrgRole = (value: unknown): OrgRole | undefined => normalizeOrgRoleValue(value);
  const normalizeAccessMode = (value: unknown): DeptHeadAccessMode | undefined =>
    normalizeDeptHeadAccessMode(value);
  const normalizeDelegatedFlag = (value: unknown): boolean | undefined => normalizeDelegatedBoolean(value);
  const resolveRoleFromOrgRole = (role: unknown, orgRole: OrgRole | undefined): UserRole => {
    return normalizeRole(role, orgRole);
  };
  const getDefaultNameFromEmail = (value: string): string => normalizeEmail(value).split('@')[0] || 'User';
  const resolveDefaultOrgView = (
    source: Pick<User, 'orgRole' | 'role'> | null | undefined
  ): OrgViewMode => {
    if (source?.role === 'super_admin' || source?.role === 'admin' || source?.orgRole === 'admin') {
      return 'admin';
    }

    if (source?.orgRole === 'dept_head') {
      return 'dept_head';
    }

    return 'employee';
  };

  const resolveActiveOrgView = useCallback(
    async (account: User): Promise<OrgViewMode> => {
      const defaultView = resolveDefaultOrgView(account);
      if (defaultView !== 'dept_head') {
        return defaultView;
      }

      const storedView = await getActiveOrgViewPreference(account.email).catch(() => null);
      if (storedView === 'employee' || storedView === 'dept_head') {
        return storedView;
      }

      return 'dept_head';
    },
    []
  );

  const toSessionUser = useCallback(
    (
      source: Pick<
        DbUser,
        | 'email'
        | 'name'
        | 'photoUrl'
        | 'role'
        | 'orgRole'
        | 'departmentHeadUserId'
        | 'departmentHeadEmail'
        | 'departmentHeadName'
        | 'departmentHeadAssignedAt'
        | 'deptHeadAccessMode'
        | 'deptHeadCanRename'
        | 'deptHeadCanDelete'
      >
    ): User => {
      const orgRole = normalizeOrgRole(source.orgRole);
      const deptHeadAccessMode = normalizeAccessMode(source.deptHeadAccessMode);
      const deptHeadCanRename = normalizeDelegatedFlag(source.deptHeadCanRename);
      const deptHeadCanDelete = normalizeDelegatedFlag(source.deptHeadCanDelete);

      return {
        email: normalizeEmail(source.email),
        name: source.name?.trim() || getDefaultNameFromEmail(source.email),
        photoUrl: source.photoUrl,
        role: resolveRoleFromOrgRole(source.role, orgRole),
        orgRole,
        departmentHeadUserId: source.departmentHeadUserId,
        departmentHeadEmail: source.departmentHeadEmail
          ? normalizeEmail(source.departmentHeadEmail)
          : undefined,
        departmentHeadName: source.departmentHeadName,
        departmentHeadAssignedAt: source.departmentHeadAssignedAt,
        deptHeadAccessMode,
        deptHeadCanRename,
        deptHeadCanDelete,
      };
    },
    []
  );

  const clearSessionState = useCallback(() => {
    setUser(null);
    setCurrentUser(DEFAULT_CURRENT_USER);
    setActiveOrgViewState('employee');
  }, []);

  const clearPersistedSession = useCallback(async () => {
    await Promise.all([clearStoredAuthSession(), clearStoredResetPasswordEmail()]).catch(() => undefined);
    clearSessionState();
  }, [clearSessionState]);

  const normalizeDbUser = useCallback((record: DbUserRecord): DbUser => {
    return {
      id: record.id,
      email: record.email,
      name: record.name?.trim() || resolveNameFromEmail(record.email),
      department: record.department,
      photoUrl: record.photoUrl,
      password: record.password,
      passwordHash: record.passwordHash,
      role: record.role,
      orgRole: record.orgRole,
      departmentHeadUserId: record.departmentHeadUserId || undefined,
      departmentHeadEmail: record.departmentHeadEmail || undefined,
      departmentHeadName: record.departmentHeadName || undefined,
      departmentHeadAssignedAt: record.departmentHeadAssignedAt || undefined,
      deptHeadAccessMode: record.deptHeadAccessMode,
      deptHeadCanRename: record.deptHeadCanRename,
      deptHeadCanDelete: record.deptHeadCanDelete,
      suspendedAt: record.suspendedAt,
      createdAt: record.createdAt,
    };
  }, []);

  const applyUserProfile = useCallback(
    async (profile: DbUser) => {
      if (isSuspended(profile)) {
        await clearPersistedSession();
        throw new Error('This account has been suspended. Contact an administrator.');
      }

      const nextUser = toSessionUser(profile);
      setUser(nextUser);
      setCurrentUser(nextUser.email);

      const nextView = await resolveActiveOrgView(nextUser);
      setActiveOrgViewState(nextView);
    },
    [clearPersistedSession, resolveActiveOrgView, toSessionUser]
  );

  const applyAuthResponse = useCallback(
    async (response: AuthApiResponse) => {
      await saveStoredAuthSession({
        accessToken: response.accessToken,
        expiresAt: response.expiresAt,
        userEmail: response.user.email,
      });
      await applyUserProfile(normalizeDbUser(response.user));
    },
    [applyUserProfile, normalizeDbUser]
  );

  const getDbUserByEmail = useCallback(async (email: string): Promise<DbUser | null> => {
    const normalizedEmail = normalizeEmail(email);
    const response = await dataFetch(`/users?email=${encodeURIComponent(normalizedEmail)}`);
    if (response.status === 401) {
      return null;
    }

    if (!response.ok) {
      throw new Error('Unable to reach user profile backend. Verify your API configuration.');
    }

    const users = (await response.json()) as DbUser[];
    return users[0] || null;
  }, []);

  const syncFromStoredSession = useCallback(
    async (forceRefresh: boolean = false) => {
      const storedSession = await getStoredAuthSession();
      if (!storedSession?.accessToken) {
        clearSessionState();
        return;
      }

      const expiresAtMs = new Date(storedSession.expiresAt).getTime();
      const shouldRefresh =
        forceRefresh || !Number.isFinite(expiresAtMs) || expiresAtMs - Date.now() <= TOKEN_REFRESH_BUFFER_MS;

      if (shouldRefresh) {
        const refreshed = await refreshTokenRequest(storedSession.accessToken);
        await applyAuthResponse(refreshed);
        return;
      }

      const profile = await getCurrentUserRequest(storedSession.accessToken);
      await applyUserProfile(normalizeDbUser(profile));
    },
    [applyAuthResponse, applyUserProfile, clearSessionState, normalizeDbUser]
  );

  useEffect(() => {
    let isMounted = true;

    const initializeAuth = async () => {
      try {
        await syncFromStoredSession();
      } catch (error) {
        console.warn('Failed to initialize auth session:', error);
        await clearPersistedSession();
      } finally {
        if (isMounted) {
          setIsInitialized(true);
        }
      }
    };

    void initializeAuth();

    return () => {
      isMounted = false;
    };
  }, [clearPersistedSession, syncFromStoredSession]);

  useEffect(() => {
    if (!user?.email) {
      return;
    }

    let isCancelled = false;
    const normalizedEmail = normalizeEmail(user.email);

    const enforceSuspensionState = async () => {
      try {
        const profile = await getDbUserByEmail(normalizedEmail);
        if (!profile || isCancelled) {
          return;
        }

        if (isSuspended(profile)) {
          await clearPersistedSession();
          return;
        }

        const nextUser = toSessionUser(profile);
        const hasProfileChanges =
          nextUser.name !== user.name ||
          nextUser.photoUrl !== user.photoUrl ||
          nextUser.role !== user.role ||
          nextUser.orgRole !== user.orgRole ||
          nextUser.departmentHeadUserId !== user.departmentHeadUserId ||
          nextUser.departmentHeadEmail !== user.departmentHeadEmail ||
          nextUser.departmentHeadName !== user.departmentHeadName ||
          nextUser.departmentHeadAssignedAt !== user.departmentHeadAssignedAt ||
          nextUser.deptHeadAccessMode !== user.deptHeadAccessMode ||
          nextUser.deptHeadCanRename !== user.deptHeadCanRename ||
          nextUser.deptHeadCanDelete !== user.deptHeadCanDelete;

        if (hasProfileChanges && !isCancelled) {
          setUser((current) => {
            if (!current || normalizeEmail(current.email) !== normalizeEmail(nextUser.email)) {
              return current;
            }

            return nextUser;
          });
        }
      } catch {
        // Ignore transient sync failures and retry on next interval.
      }
    };

    void enforceSuspensionState();

    const intervalId = setInterval(() => {
      void enforceSuspensionState();
    }, PROFILE_SYNC_INTERVAL_MS);

    const documentRef = Platform.OS === 'web' ? (globalThis as { document?: Document }).document : undefined;
    const handleVisibilityChange = () => {
      if (documentRef?.visibilityState === 'visible') {
        void enforceSuspensionState();
      }
    };

    documentRef?.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isCancelled = true;
      clearInterval(intervalId);
      documentRef?.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clearPersistedSession, getDbUserByEmail, toSessionUser, user]);

  const signIn = useCallback(async (email: string, password: string) => {
    setIsLoading(true);

    try {
      const normalizedEmail = normalizeEmail(email || DEFAULT_CURRENT_USER);
      const response = await signInRequest(normalizedEmail, password);
      await applyAuthResponse(response);
    } catch (error) {
      throw new Error(mapApiAuthError(error instanceof Error ? error.message : String(error || '')));
    } finally {
      setIsLoading(false);
    }
  }, [applyAuthResponse]);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    setIsLoading(true);

    try {
      const normalizedEmail = normalizeEmail(email || DEFAULT_CURRENT_USER);

      if (!isStrongPassword(password)) {
        throw new Error('Password must be at least 8 characters with at least one number.');
      }

      const displayName = name.trim() || resolveNameFromEmail(normalizedEmail);
      const response = await signUpRequest(displayName, normalizedEmail, password);
      await applyAuthResponse(response);
    } catch (error) {
      throw new Error(mapApiAuthError(error instanceof Error ? error.message : String(error || '')));
    } finally {
      setIsLoading(false);
    }
  }, [applyAuthResponse]);

  const signInWithGoogle = useCallback(async () => {
    throw new Error('Google sign-in is not available during the ASP.NET auth migration yet.');
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<{ message: string; resetToken?: string }> => {
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail) {
      throw new Error('Please enter your email address.');
    }

    const result = await requestPasswordResetRequest(normalizedEmail);
    await setStoredResetPasswordEmail(normalizedEmail);
    return result;
  }, []);

  const resetPassword = useCallback(async (token: string, newPassword: string): Promise<void> => {
    if (!isStrongPassword(newPassword)) {
      throw new Error('New password must be at least 8 characters with at least one number.');
    }

    const email = await getStoredResetPasswordEmail();
    if (!email) {
      throw new Error('Request a password reset first so the app knows which email to reset.');
    }

    await resetPasswordRequest(email, token, newPassword);
    await clearStoredResetPasswordEmail();
  }, []);

  const signOut = useCallback(async () => {
    setIsLoading(true);

    try {
      const accessToken = await getStoredAccessToken();
      if (accessToken) {
        await signOutRequest(accessToken).catch(() => undefined);
      }
    } finally {
      await clearPersistedSession();
      setIsLoading(false);
    }
  }, [clearPersistedSession]);

  const refreshUser = useCallback(async () => {
    try {
      await syncFromStoredSession(true);
    } catch (error) {
      throw new Error(mapApiAuthError(error instanceof Error ? error.message : String(error || '')));
    }
  }, [syncFromStoredSession]);

  const setActiveOrgView = useCallback(
    async (view: OrgViewMode) => {
      if (!user?.email) {
        return;
      }

      const defaultView = resolveDefaultOrgView(user);

      if (defaultView === 'dept_head') {
        const nextView: OrgViewMode = view === 'employee' ? 'employee' : 'dept_head';
        setActiveOrgViewState(nextView);
        await setActiveOrgViewPreference(nextView, user.email);
        return;
      }

      setActiveOrgViewState(defaultView);
    },
    [user]
  );

  const updateProfile = useCallback(async (updates: UpdateProfileData) => {
    if (!user?.email) {
      throw new Error('User not authenticated.');
    }

    if (typeof updates.email === 'string' && normalizeEmail(updates.email) !== normalizeEmail(user.email)) {
      throw new Error('Email updates require verification and are not supported in this form yet.');
    }

    setIsLoading(true);

    try {
      const accessToken = await getStoredAccessToken();
      if (!accessToken) {
        throw new Error('Session expired. Sign in again and retry.');
      }

      const updatedProfile = await updateProfileRequest(accessToken, updates);
      await applyUserProfile(normalizeDbUser(updatedProfile));
    } finally {
      setIsLoading(false);
    }
  }, [applyUserProfile, normalizeDbUser, user?.email]);

  const changePassword = useCallback(async (data: ChangePasswordData) => {
    if (!user?.email) {
      throw new Error('User not authenticated.');
    }

    if (!data.currentPassword.trim()) {
      throw new Error('Please enter your current password.');
    }

    if (!isStrongPassword(data.newPassword)) {
      throw new Error('New password must be at least 8 characters with at least one number.');
    }

    if (data.currentPassword === data.newPassword) {
      throw new Error('New password must be different from current password.');
    }

    setIsLoading(true);

    try {
      const accessToken = await getStoredAccessToken();
      if (!accessToken) {
        throw new Error('Session expired. Sign in again and retry.');
      }

      await changePasswordRequest(accessToken, data);
    } catch (error) {
      throw new Error(mapApiAuthError(error instanceof Error ? error.message : String(error || '')));
    } finally {
      setIsLoading(false);
    }
  }, [user?.email]);

  const isAdmin = user?.role ? isAdminRole(user.role) : false;
  const isSuperAdmin = user?.role === 'super_admin';

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin,
        isSuperAdmin,
        activeOrgView,
        isLoading,
        isInitialized,
        signIn,
        signUp,
        signInWithGoogle,
        requestPasswordReset,
        resetPassword,
        signOut,
        refreshUser,
        setActiveOrgView,
        updateProfile,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthProvider;
