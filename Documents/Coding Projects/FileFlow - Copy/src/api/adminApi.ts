import { API_BASE_URL, getCurrentUser } from '../config/mockServer';
import { dataFetch } from '../config/dataApi';
import { getStoredAccessToken } from '../services/AuthSession';
import type { ActivityLog } from '@/types/activity';
import type { DbUserRecord } from '@/types/api';
import type { DeptHeadAccessMode, UserRole } from '@/types/auth';
import type { Item } from '@/types/file';
import type { FileItem, FolderItem } from '@/types/file';
import type { InAppNotification } from '@/types/notification';
import type { OrgRole } from '@/types/qr';
import { isFileItem } from '@/types/file';
import type { ShareEntry } from '@/types/sharing';
import {
  canCreateOrPromoteAdmin,
  canManageTargetAccount,
  isAdminRole,
  normalizeDeptHeadAccessMode,
  normalizeOrgRole,
  normalizeSystemRole,
} from '@/services/rbac';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  department?: string;
  photoUrl?: string;
  role: UserRole;
  orgRole?: OrgRole;
  departmentHeadUserId?: string;
  departmentHeadEmail?: string;
  departmentHeadName?: string;
  departmentHeadAssignedAt?: string;
  deptHeadAccessMode?: DeptHeadAccessMode;
  deptHeadCanRename?: boolean;
  deptHeadCanDelete?: boolean;
  suspendedAt?: string | null;
  createdAt?: string;
}

export interface AdminUserCreateInput {
  email: string;
  name: string;
  password: string;
  role: UserRole;
  orgRole?: OrgRole;
  department?: string;
  photoUrl?: string;
  departmentHeadUserId?: string;
  departmentHeadEmail?: string;
  departmentHeadName?: string;
  departmentHeadAssignedAt?: string;
  deptHeadAccessMode?: DeptHeadAccessMode;
  deptHeadCanRename?: boolean;
  deptHeadCanDelete?: boolean;
}

export interface AdminUserCreateResult {
  user: AdminUser;
  requiresEmailConfirmation: boolean;
}

export interface AdminUserUpdateInput {
  email?: string;
  name?: string;
  password?: string;
  role?: UserRole;
  orgRole?: OrgRole;
  department?: string;
  photoUrl?: string;
  departmentHeadUserId?: string;
  departmentHeadEmail?: string;
  departmentHeadName?: string;
  departmentHeadAssignedAt?: string;
  deptHeadAccessMode?: DeptHeadAccessMode;
  deptHeadCanRename?: boolean;
  deptHeadCanDelete?: boolean;
}

export interface AdminUserOwnedFile {
  id: string;
  name: string;
  size: number;
  modifiedAt: string;
  source: 'personal';
}

export interface AdminUserInsight {
  userId: string;
  email: string;
  filesOwnedCount: number;
  foldersOwnedCount: number;
  totalOwnedBytes: number;
  ownedFiles: AdminUserOwnedFile[];
  recentActivity: ActivityLog[];
}

export interface ActivityBreakdownMetric {
  action: string;
  count: number;
  percentage: number;
}

export interface DailyActivityPoint {
  label: string;
  count: number;
}

export interface TopSharedItem {
  id: string;
  name: string;
  owner: string;
  type: Item['type'];
  sharedCount: number;
}

export interface AdminDashboardData {
  users: AdminUser[];
  userInsights: Record<string, AdminUserInsight>;
  recentActivity: ActivityLog[];
  activityBreakdown: ActivityBreakdownMetric[];
  dailyActivity: DailyActivityPoint[];
  topSharedItems: TopSharedItem[];
  storage: {
    totalBytes: number;
    personalBytes: number;
    trashedBytes: number;
  };
  kpis: {
    totalUsers: number;
    adminUsers: number;
    newUsers30d: number;
    activeFiles: number;
    activeFolders: number;
    trashedItems: number;
    storageBytes: number;
  };
}

type AdminApiItemRecord = Record<string, unknown> & {
  id?: unknown;
  parentId?: unknown;
  name?: unknown;
  description?: unknown;
  type?: unknown;
  owner?: unknown;
  department?: unknown;
  createdAt?: unknown;
  modifiedAt?: unknown;
  sharedWith?: unknown;
  sharedWithJson?: unknown;
  starred?: unknown;
  deletedAt?: unknown;
  uploadCategory?: unknown;
  storagePath?: unknown;
  archiveRoot?: unknown;
  documentYear?: unknown;
  procurementType?: unknown;
  projectName?: unknown;
  documentType?: unknown;
  bacResolutionNumber?: unknown;
  supplierContractor?: unknown;
  documentDate?: unknown;
  uploadedBy?: unknown;
  uploadedAt?: unknown;
  mimeType?: unknown;
  size?: unknown;
  extension?: unknown;
  previewUri?: unknown;
};

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeDepartment(value?: string): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeDepartmentOptionName(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
}

function normalizeShareEntries(value: unknown): ShareEntry[] {
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (!entry || typeof entry !== 'object') {
          return null;
        }

        const record = entry as Record<string, unknown>;
        const email = typeof record.email === 'string' ? normalizeEmail(record.email) : '';
        if (!email) {
          return null;
        }

        const permission = record.permission === 'owner' ? 'owner' : 'viewer';
        return { email, permission } as ShareEntry;
      })
      .filter(Boolean) as ShareEntry[];
  }

  if (typeof value === 'string' && value.trim()) {
    try {
      return normalizeShareEntries(JSON.parse(value));
    } catch {
      return [];
    }
  }

  return [];
}

function normalizeAdminItem(record: AdminApiItemRecord): Item {
  const type = record.type === 'folder' ? 'folder' : 'file';
  const base = {
    id: String(record.id || ''),
    parentId: typeof record.parentId === 'string' ? record.parentId : null,
    name: String(record.name || ''),
    description: typeof record.description === 'string' ? record.description : undefined,
    type,
    owner: String(record.owner || ''),
    department: typeof record.department === 'string' ? record.department : undefined,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    modifiedAt: typeof record.modifiedAt === 'string' ? record.modifiedAt : new Date().toISOString(),
    sharedWith: normalizeShareEntries(record.sharedWith ?? record.sharedWithJson),
    starred: typeof record.starred === 'boolean' ? record.starred : false,
    deletedAt: typeof record.deletedAt === 'string' ? record.deletedAt : undefined,
    uploadCategory: record.uploadCategory === 'bac' ? 'bac' : 'normal',
    storagePath: typeof record.storagePath === 'string' ? record.storagePath : undefined,
    archiveRoot: typeof record.archiveRoot === 'string' ? record.archiveRoot : undefined,
    documentYear: typeof record.documentYear === 'number' ? record.documentYear : undefined,
    procurementType: typeof record.procurementType === 'string' ? record.procurementType : undefined,
    projectName: typeof record.projectName === 'string' ? record.projectName : undefined,
    documentType: typeof record.documentType === 'string' ? record.documentType : undefined,
    bacResolutionNumber:
      typeof record.bacResolutionNumber === 'string' ? record.bacResolutionNumber : undefined,
    supplierContractor:
      typeof record.supplierContractor === 'string' ? record.supplierContractor : undefined,
    documentDate: typeof record.documentDate === 'string' ? record.documentDate : undefined,
    uploadedBy: typeof record.uploadedBy === 'string' ? record.uploadedBy : undefined,
    uploadedAt: typeof record.uploadedAt === 'string' ? record.uploadedAt : new Date().toISOString(),
  };

  if (type === 'folder') {
    return base as FolderItem;
  }

  return {
    ...base,
    mimeType: typeof record.mimeType === 'string' ? record.mimeType : 'application/octet-stream',
    size: typeof record.size === 'number' ? record.size : 0,
    extension: typeof record.extension === 'string' ? record.extension : '',
    previewUri: typeof record.previewUri === 'string' ? record.previewUri : undefined,
  } as FileItem;
}

function normalizeRole(value: unknown, orgRoleValue?: unknown): UserRole {
  return normalizeSystemRole({ role: value, orgRole: orgRoleValue });
}

function resolveProvisionTargetRole(role: UserRole, orgRoleValue?: OrgRole): ProvisionTargetRole {
  const systemRole = normalizeRole(role, orgRoleValue);
  if (systemRole === 'admin') {
    return 'admin';
  }

  const normalizedOrgRole = normalizeOrgRole(orgRoleValue);
  if (normalizedOrgRole === 'dept_head') {
    return 'dept_head';
  }

  if (normalizedOrgRole === 'bac_secretariat') {
    return 'bac_secretariat';
  }

  return 'employee';
}

function describeDeptHeadAccessMode(value?: DeptHeadAccessMode): string {
  return value === 'uploader' ? 'uploader' : 'view-only';
}

function normalizeDelegatedBoolean(value: unknown): boolean | undefined {
  return value === true || value === false ? value : undefined;
}

function normalizeDelegatedArchivePermissions(input: {
  deptHeadAccessMode?: unknown;
  deptHeadCanRename?: unknown;
  deptHeadCanDelete?: unknown;
}): {
  deptHeadAccessMode: DeptHeadAccessMode;
  deptHeadCanRename: boolean;
  deptHeadCanDelete: boolean;
} {
  const normalizedMode = normalizeDeptHeadAccessMode(input.deptHeadAccessMode) || 'view_only';
  let canRename = normalizeDelegatedBoolean(input.deptHeadCanRename) === true;
  let canDelete = normalizeDelegatedBoolean(input.deptHeadCanDelete) === true;

  if (normalizedMode !== 'uploader') {
    canRename = false;
    canDelete = false;
  }

  if (canDelete) {
    canRename = true;
  }

  if (!canRename) {
    canDelete = false;
  }

  return {
    deptHeadAccessMode: normalizedMode,
    deptHeadCanRename: canRename,
    deptHeadCanDelete: canDelete,
  };
}

function describeDelegatedArchivePermissions(input: {
  deptHeadAccessMode?: unknown;
  deptHeadCanRename?: unknown;
  deptHeadCanDelete?: unknown;
}): string {
  const normalized = normalizeDelegatedArchivePermissions(input);
  if (normalized.deptHeadAccessMode !== 'uploader') {
    return 'view-only';
  }

  if (normalized.deptHeadCanDelete) {
    return 'uploader with rename and delete';
  }

  if (normalized.deptHeadCanRename) {
    return 'uploader with rename only';
  }

  return 'uploader without rename or delete';
}

function isMissingDeptHeadAccessModeColumnError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error || '');
  const normalized = message.toLowerCase();
  return (
    normalized.includes('schema cache') &&
    (normalized.includes('deptheadaccessmode') ||
      normalized.includes('deptheadcanrename') ||
      normalized.includes('deptheadcandelete'))
  );
}

function createDeptHeadAccessModeMigrationError(): Error {
  return new Error(
    'Delegated archive access is currently unavailable because the backend could not read the delegated department permission fields. Verify the API and database are up to date, then try again.'
  );
}

async function getCurrentAccessToken(): Promise<string | null> {
  return getStoredAccessToken();
}

async function tryProvisionAuthUserViaAdminApi(input: {
  email: string;
  password: string;
  name: string;
  targetRole: ProvisionTargetRole;
  department?: string;
  photoUrl?: string;
  departmentHeadUserId?: string;
  departmentHeadEmail?: string;
  departmentHeadName?: string;
  departmentHeadAssignedAt?: string;
  deptHeadAccessMode?: DeptHeadAccessMode;
  deptHeadCanRename?: boolean;
  deptHeadCanDelete?: boolean;
  actingUserEmail?: string;
}): Promise<ProvisionAuthUserResult | null> {
  const actingUserId = normalizeEmail(input.actingUserEmail || getCurrentUser());
  if (!actingUserId) {
    return null;
  }

  const accessToken = await getCurrentAccessToken();
  if (!accessToken) {
    throw new Error('Admin provisioning requires an authenticated session. Sign in again and retry.');
  }

  const requestHeaders: HeadersInit = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${accessToken}`,
  };

  let response: Response;
  try {
    response = await fetch(`${ADMIN_PROVISION_API_BASE_URL}/api/admin/users/provision`, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify({
        email: input.email,
        password: input.password,
        name: input.name,
        targetRole: input.targetRole,
        department: input.department,
        photoUrl: input.photoUrl,
        departmentHeadUserId: input.departmentHeadUserId,
        departmentHeadEmail: input.departmentHeadEmail,
        departmentHeadName: input.departmentHeadName,
        departmentHeadAssignedAt: input.departmentHeadAssignedAt,
        deptHeadAccessMode: input.deptHeadAccessMode,
        deptHeadCanRename: input.deptHeadCanRename,
        deptHeadCanDelete: input.deptHeadCanDelete,
      }),
    });
  } catch {
    return null;
  }

  if (response.status === 404 || response.status === 405) {
    return null;
  }

  let payload: AdminAuthProvisionApiPayload | undefined;
  try {
    payload = (await response.json()) as AdminAuthProvisionApiPayload;
  } catch {
    payload = undefined;
  }

  if (!response.ok) {
    throw new Error(
      mapAuthProvisionError(
        typeof payload?.message === 'string' && payload.message.trim()
          ? payload.message
          : `Unable to create login credentials (${response.status}).`
      )
    );
  }

  const authUserId = typeof payload?.authUserId === 'string' ? payload.authUserId.trim() : '';
  if (!authUserId) {
    throw new Error('Unable to create login credentials. Provision API returned no user id.');
  }

  return {
    authUserId,
    requiresEmailConfirmation: Boolean(payload?.requiresEmailConfirmation),
  };
}

type ProvisionAuthUserResult = {
  authUserId: string;
  requiresEmailConfirmation: boolean;
};

type ProvisionTargetRole = 'admin' | 'dept_head' | 'bac_secretariat' | 'employee';

type AdminAuthProvisionApiPayload = {
  authUserId?: string;
  requiresEmailConfirmation?: boolean;
  message?: string;
};

const ADMIN_PROVISION_API_BASE_URL = (() => {
  const configured = (process.env.EXPO_PUBLIC_ADMIN_API_URL || '').trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }

  return API_BASE_URL.replace(/\/$/, '');
})();

function mapAuthProvisionError(message: string): string {
  const normalized = String(message || '').toLowerCase();

  if (normalized.includes('already registered') || normalized.includes('already exists')) {
    return 'Email already exists in authentication. Use a different email address.';
  }

  if (normalized.includes('weak password')) {
    return 'Password is too weak. Use at least 8 characters with one number.';
  }

  if (normalized.includes('email address') && normalized.includes('invalid')) {
    return 'Enter a valid email address that can receive email (e.g. user@gmail.com).';
  }

  if (normalized.includes('database error')) {
    return 'Unable to create login credentials due to a backend database error. Check the API logs and try again.';
  }

  if (normalized.includes('signup disabled')) {
    return 'Account creation is currently disabled on the backend. Enable admin provisioning or sign-up support, then try again.';
  }

  return message || 'Unable to create login credentials.';
}

async function provisionAuthUser(input: {
  email: string;
  password: string;
  name: string;
  targetRole: ProvisionTargetRole;
  department?: string;
  photoUrl?: string;
  departmentHeadUserId?: string;
  departmentHeadEmail?: string;
  departmentHeadName?: string;
  departmentHeadAssignedAt?: string;
  deptHeadAccessMode?: DeptHeadAccessMode;
  deptHeadCanRename?: boolean;
  deptHeadCanDelete?: boolean;
  actingUserEmail?: string;
}): Promise<ProvisionAuthUserResult> {
  const apiProvisionResult = await tryProvisionAuthUserViaAdminApi(input);
  if (apiProvisionResult) {
    return apiProvisionResult;
  }

  throw new Error(
    'Unable to create login credentials because the ASP.NET admin provisioning endpoint is unavailable. Start the C# API and set EXPO_PUBLIC_ADMIN_API_URL if needed.'
  );
}

function isSuspendedUser(record: Pick<DbUserRecord, 'suspendedAt'>): boolean {
  return typeof record.suspendedAt === 'string' && record.suspendedAt.trim().length > 0;
}

function fallbackNameFromEmail(email: string): string {
  return normalizeEmail(email).split('@')[0] || 'User';
}

function getDepartmentKey(value?: string | null): string {
  const normalized = normalizeDepartment(value || undefined);
  return normalized ? normalized.toLowerCase() : '';
}

function describeUserDisplay(record: Pick<DbUserRecord, 'name' | 'email'>): string {
  const name = typeof record.name === 'string' ? record.name.trim() : '';
  if (name) {
    return name;
  }

  return normalizeEmail(String(record.email || '')) || 'the assigned user';
}

function findActiveDepartmentHeadByDepartment(
  records: DbUserRecord[],
  department?: string,
  options?: { excludeUserId?: string }
): DbUserRecord | null {
  const departmentKey = getDepartmentKey(department);
  if (!departmentKey) {
    return null;
  }

  const excludedId = String(options?.excludeUserId || '').trim();

  return (
    records.find((candidate) => {
      if (excludedId && String(candidate.id || '').trim() === excludedId) {
        return false;
      }

      if (normalizeOrgRole(candidate.orgRole) !== 'dept_head') {
        return false;
      }

      if (isSuspendedUser(candidate)) {
        return false;
      }

      return getDepartmentKey(candidate.department) === departmentKey;
    }) || null
  );
}

async function reassignDepartmentEmployeesToHead(
  records: DbUserRecord[],
  headRecord: Pick<DbUserRecord, 'id' | 'email' | 'name' | 'department'>
): Promise<number> {
  const headId = String(headRecord.id || '').trim();
  const headEmail = normalizeEmail(String(headRecord.email || ''));
  const departmentKey = getDepartmentKey(headRecord.department);

  if (!headId || !headEmail || !departmentKey) {
    return 0;
  }

  let updatedCount = 0;

  for (const candidate of records) {
    const candidateId = String(candidate.id || '').trim();
    if (!candidateId || candidateId === headId) {
      continue;
    }

    if (normalizeRole(candidate.role, candidate.orgRole) !== 'user') {
      continue;
    }

    if (normalizeOrgRole(candidate.orgRole) === 'dept_head') {
      continue;
    }

    if (getDepartmentKey(candidate.department) !== departmentKey) {
      continue;
    }

    const assignedHeadId = String(candidate.departmentHeadUserId || '').trim();
    const assignedHeadEmail = normalizeEmail(String(candidate.departmentHeadEmail || ''));
    if (assignedHeadId === headId || assignedHeadEmail === headEmail) {
      continue;
    }

    const patchPayload: Partial<DbUserRecord> = {
      departmentHeadUserId: headId,
      departmentHeadEmail: headEmail,
      departmentHeadName: describeUserDisplay(headRecord),
      departmentHeadAssignedAt: new Date().toISOString(),
    };

    const updatedUser = await request<DbUserRecord>(`/users/${encodeURIComponent(candidateId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patchPayload),
    });

    const candidateIndex = records.findIndex((entry) => String(entry.id || '').trim() === candidateId);
    if (candidateIndex >= 0) {
      records[candidateIndex] = {
        ...records[candidateIndex],
        ...updatedUser,
      };
    }

    updatedCount += 1;
  }

  return updatedCount;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(init?.headers ?? {}),
  };

  const response = await dataFetch(path, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = `Admin request failed (${response.status})`;
    try {
      const payload = (await response.json()) as { message?: string };
      if (payload?.message) {
        message = payload.message;
      }
    } catch {
      // Keep fallback message when response body is not JSON.
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function toAdminUser(record: DbUserRecord): AdminUser {
  const email = normalizeEmail(record.email);

  return {
    id: String(record.id ?? email),
    email,
    name: record.name?.trim() || fallbackNameFromEmail(email),
    department: normalizeDepartment(record.department),
    photoUrl: record.photoUrl,
    role: normalizeRole(record.role, record.orgRole),
    orgRole: normalizeOrgRole(record.orgRole),
    departmentHeadUserId:
      typeof record.departmentHeadUserId === 'string' ? record.departmentHeadUserId : undefined,
    departmentHeadEmail:
      typeof record.departmentHeadEmail === 'string'
        ? normalizeEmail(record.departmentHeadEmail)
        : undefined,
    departmentHeadName:
      typeof record.departmentHeadName === 'string' ? record.departmentHeadName : undefined,
    departmentHeadAssignedAt:
      typeof record.departmentHeadAssignedAt === 'string'
        ? record.departmentHeadAssignedAt
        : undefined,
    deptHeadAccessMode: normalizeDeptHeadAccessMode(record.deptHeadAccessMode),
    deptHeadCanRename: normalizeDelegatedBoolean(record.deptHeadCanRename),
    deptHeadCanDelete: normalizeDelegatedBoolean(record.deptHeadCanDelete),
    suspendedAt: record.suspendedAt || null,
    createdAt: record.createdAt,
  };
}

async function notifyDeptHeadDelegatedPermissionsChange(input: {
  actorEmail: string;
  targetUser: DbUserRecord;
  deptHeadAccessMode: DeptHeadAccessMode;
  deptHeadCanRename: boolean;
  deptHeadCanDelete: boolean;
}): Promise<void> {
  const recipientEmail = normalizeEmail(String(input.targetUser.email || ''));
  const actorEmail = normalizeEmail(input.actorEmail || '');
  if (!recipientEmail || recipientEmail === actorEmail) {
    return;
  }

  await request<InAppNotification>('/notifications', {
    method: 'POST',
    body: JSON.stringify({
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      recipientEmail,
      actorEmail: actorEmail || undefined,
      type: 'general',
      title: 'Department access updated',
      message: `Your department head set your delegated archive access to ${describeDelegatedArchivePermissions(
        input
      )}.`,
      read: false,
      createdAt: new Date().toISOString(),
      metadata: {
        event: 'dept_head_access_permissions_changed',
        targetUserId: String(input.targetUser.id || ''),
        deptHeadAccessMode: input.deptHeadAccessMode,
        deptHeadCanRename: input.deptHeadCanRename,
        deptHeadCanDelete: input.deptHeadCanDelete,
      },
    }),
  }).catch(() => undefined);
}

async function notifyAdminAccountsOfDeptHeadDelegatedPermissionsChange(input: {
  records: DbUserRecord[];
  actorEmail: string;
  actorName?: string;
  targetUser: DbUserRecord;
  deptHeadAccessMode: DeptHeadAccessMode;
  deptHeadCanRename: boolean;
  deptHeadCanDelete: boolean;
}): Promise<void> {
  const actorEmail = normalizeEmail(input.actorEmail || '');
  const targetEmail = normalizeEmail(String(input.targetUser.email || ''));
  if (!targetEmail) {
    return;
  }

  const actorName =
    (typeof input.actorName === 'string' && input.actorName.trim()) ||
    (actorEmail ? fallbackNameFromEmail(actorEmail) : 'A department head');
  const targetName =
    (typeof input.targetUser.name === 'string' && input.targetUser.name.trim()) ||
    fallbackNameFromEmail(targetEmail);

  const adminRecipients = input.records
    .filter((candidate) => isAdminRole(normalizeRole(candidate.role, candidate.orgRole)))
    .map((candidate) => normalizeEmail(candidate.email))
    .filter((email, index, entries) => Boolean(email) && entries.indexOf(email) === index);

  if (adminRecipients.length === 0) {
    return;
  }

  await Promise.all(
    adminRecipients.map((recipientEmail) =>
      request<InAppNotification>('/notifications', {
        method: 'POST',
        body: JSON.stringify({
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
          recipientEmail,
          actorEmail: actorEmail || undefined,
          type: 'general',
          title: 'Delegated archive access updated',
          message: `${actorName} set ${targetName} (${targetEmail}) to ${describeDelegatedArchivePermissions(
            input
          )}.`,
          read: false,
          createdAt: new Date().toISOString(),
          metadata: {
            event: 'dept_head_access_permissions_changed_admin',
            targetUserId: String(input.targetUser.id || ''),
            targetEmail,
            deptHeadAccessMode: input.deptHeadAccessMode,
            deptHeadCanRename: input.deptHeadCanRename,
            deptHeadCanDelete: input.deptHeadCanDelete,
          },
        }),
      }).catch(() => undefined)
    )
  );
}

export interface DepartmentOption {
  id: string;
  name: string;
  createdAt?: string;
  createdBy?: string;
}

async function fetchAllUsers(): Promise<DbUserRecord[]> {
  return request<DbUserRecord[]>('/users');
}

function countSuperAdmins(records: DbUserRecord[]): number {
  return records.filter((candidate) => normalizeRole(candidate.role, candidate.orgRole) === 'super_admin').length;
}

function findUserByEmail(records: DbUserRecord[], email: string): DbUserRecord | null {
  const normalizedEmail = normalizeEmail(email);
  return records.find((candidate) => normalizeEmail(candidate.email) === normalizedEmail) || null;
}

function findUserById(records: DbUserRecord[], id: string): DbUserRecord | null {
  return records.find((candidate) => String(candidate.id) === id) || null;
}

function getActingUserContext(records: DbUserRecord[], actingUserEmail?: string): {
  record: DbUserRecord | null;
  email: string;
  role: UserRole;
} {
  const fallbackEmail = actingUserEmail?.trim() || getCurrentUser();
  const normalizedEmail = normalizeEmail(fallbackEmail);
  const actingRecord = normalizedEmail ? findUserByEmail(records, normalizedEmail) : null;

  return {
    record: actingRecord,
    email: normalizedEmail,
    role: actingRecord ? normalizeRole(actingRecord.role, actingRecord.orgRole) : 'user',
  };
}

async function logAdminAuditActivity(input: {
  actorEmail: string;
  targetUser: Pick<DbUserRecord, 'id' | 'email' | 'orgRole' | 'role'>;
  details: string;
  action?: ActivityLog['action'];
}): Promise<void> {
  const targetEmail = normalizeEmail(String(input.targetUser.email || ''));
  if (!targetEmail) {
    return;
  }

  const targetRole = normalizeRole(input.targetUser.role, input.targetUser.orgRole);
  const log: ActivityLog = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    itemId: `user:${String(input.targetUser.id ?? targetEmail)}`,
    itemName: targetEmail,
    action: input.action || 'modified',
    actor: normalizeEmail(input.actorEmail),
    timestamp: new Date().toISOString(),
    details: `[account:${targetRole}] ${input.details}`,
  };

  await request<ActivityLog>('/activityLogs', {
    method: 'POST',
    body: JSON.stringify(log),
  }).catch(() => undefined);
}

function resolveAssignedDepartmentHeadEmail(
  targetUser: Pick<DbUserRecord, 'departmentHeadEmail' | 'departmentHeadUserId'>,
  records: DbUserRecord[]
): string {
  const directEmail = normalizeEmail(String(targetUser.departmentHeadEmail || ''));
  if (directEmail) {
    return directEmail;
  }

  const headUserId = String(targetUser.departmentHeadUserId || '').trim();
  if (!headUserId) {
    return '';
  }

  const headRecord = findUserById(records, headUserId);
  if (!headRecord) {
    return '';
  }

  if (normalizeOrgRole(headRecord.orgRole) !== 'dept_head') {
    return '';
  }

  return normalizeEmail(headRecord.email);
}

async function notifyDepartmentHeadOfSuspensionChange(input: {
  records: DbUserRecord[];
  targetUser: DbUserRecord;
  actingEmail: string;
  actingName?: string;
  suspended: boolean;
}): Promise<void> {
  const recipientEmail = resolveAssignedDepartmentHeadEmail(input.targetUser, input.records);
  const actorEmail = normalizeEmail(input.actingEmail || '');
  const targetEmail = normalizeEmail(String(input.targetUser.email || ''));

  if (!recipientEmail || !targetEmail) {
    return;
  }

  if (recipientEmail === actorEmail) {
    return;
  }

  const actorName =
    (typeof input.actingName === 'string' && input.actingName.trim()) ||
    (actorEmail ? fallbackNameFromEmail(actorEmail) : 'An administrator');
  const targetName =
    (typeof input.targetUser.name === 'string' && input.targetUser.name.trim()) ||
    fallbackNameFromEmail(targetEmail);
  const eventName = input.suspended ? 'account_suspended' : 'account_reactivated';

  const notificationPayload: Omit<InAppNotification, 'id'> & { id: string } = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    recipientEmail,
    actorEmail: actorEmail || undefined,
    type: 'general',
    title: input.suspended ? 'Assigned employee suspended' : 'Assigned employee reactivated',
    message: input.suspended
      ? `${targetName} (${targetEmail}) has been suspended by ${actorName}.`
      : `${targetName} (${targetEmail}) has been reactivated by ${actorName}.`,
    read: false,
    createdAt: new Date().toISOString(),
    metadata: {
      event: eventName,
      targetUserId: String(input.targetUser.id || ''),
      targetEmail,
    },
  };

  await request<InAppNotification>('/notifications', {
    method: 'POST',
    body: JSON.stringify(notificationPayload),
  }).catch(() => undefined);
}

function hasEmailCollision(records: DbUserRecord[], email: string, excludedId?: string): boolean {
  const normalizedEmail = normalizeEmail(email);

  return records.some((candidate) => {
    if (excludedId && String(candidate.id) === excludedId) {
      return false;
    }

    return normalizeEmail(candidate.email) === normalizedEmail;
  });
}

function sumFileBytes(items: Item[]): number {
  return items.reduce((total, item) => {
    if (isFileItem(item)) {
      return total + item.size;
    }

    return total;
  }, 0);
}

function getLastNDaysLabels(days: number): Array<{ key: string; label: string }> {
  const now = new Date();
  const labels: Array<{ key: string; label: string }> = [];

  for (let index = days - 1; index >= 0; index -= 1) {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(now.getDate() - index);

    labels.push({
      key: date.toISOString().slice(0, 10),
      label: date.toLocaleDateString(undefined, { weekday: 'short' }),
    });
  }

  return labels;
}

function isNotFoundError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('(404)');
}

function toDepartmentOption(record: Record<string, unknown>): DepartmentOption | null {
  const name = normalizeDepartmentOptionName(String(record.name || ''));
  if (!name) {
    return null;
  }

  return {
    id: String(record.id || name),
    name,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : undefined,
    createdBy: typeof record.createdBy === 'string' ? normalizeEmail(record.createdBy) : undefined,
  };
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  const users = await fetchAllUsers();

  return users
    .map(toAdminUser)
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));
}

export async function listDepartmentOptions(): Promise<DepartmentOption[]> {
  try {
    const payload = await request<Record<string, unknown>[]>('/departmentOptions');

    return payload
      .map((entry) => toDepartmentOption(entry))
      .filter((entry): entry is DepartmentOption => Boolean(entry))
      .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));
  } catch (error) {
    if (isNotFoundError(error)) {
      return [];
    }

    throw error;
  }
}

export async function createDepartmentOption(input: {
  name: string;
  createdBy?: string;
}): Promise<DepartmentOption> {
  const normalizedName = normalizeDepartmentOptionName(input.name);
  if (!normalizedName) {
    throw new Error('Department name is required.');
  }

  const existing = await listDepartmentOptions();
  const duplicate = existing.find(
    (entry) => entry.name.trim().toLowerCase() === normalizedName.toLowerCase()
  );
  if (duplicate) {
    return duplicate;
  }

  try {
    const created = await request<Record<string, unknown>>('/departmentOptions', {
      method: 'POST',
      body: JSON.stringify({
        name: normalizedName,
        createdAt: new Date().toISOString(),
        createdBy: input.createdBy ? normalizeEmail(input.createdBy) : undefined,
      }),
    });

    const parsed = toDepartmentOption(created);
    if (!parsed) {
      throw new Error('Failed to create department option.');
    }

    return parsed;
  } catch (error) {
    if (isNotFoundError(error)) {
      throw new Error('Department options are unavailable. Verify the backend API and database schema, then try again.');
    }

    throw error;
  }
}

export async function deleteDepartmentOption(id: string, actingUserEmail?: string): Promise<void> {
  const optionId = String(id || '').trim();
  if (!optionId) {
    throw new Error('Department option id is required.');
  }

  const existingOptions = await listDepartmentOptions();
  const targetOption = existingOptions.find((entry) => entry.id === optionId);
  if (!targetOption) {
    throw new Error('Department option no longer exists. Refresh and try again.');
  }

  const departmentName = normalizeDepartmentOptionName(targetOption.name);
  const normalizedDepartmentName = departmentName.toLowerCase();

  const users = await fetchAllUsers();

  const linkedUserCount = users.filter((candidate) => {
    return normalizeDepartment(candidate.department)?.toLowerCase() === normalizedDepartmentName;
  }).length;

  if (linkedUserCount > 0) {
    const dependencyParts: string[] = [];
    if (linkedUserCount > 0) {
      dependencyParts.push(`${linkedUserCount} user account${linkedUserCount === 1 ? '' : 's'}`);
    }

    throw new Error(
      `Cannot delete "${departmentName}" because it is still assigned to ${dependencyParts.join(
        ' and '
      )}. Reassign them first.`
    );
  }

  try {
    await request<void>(`/departmentOptions/${encodeURIComponent(targetOption.id)}`, {
      method: 'DELETE',
    });
  } catch (error) {
    if (isNotFoundError(error)) {
      throw new Error('Department options are unavailable. Verify the backend API and database schema, then try again.');
    }

    throw error;
  }

  const actorEmail = normalizeEmail(String(actingUserEmail || ''));
  if (actorEmail) {
    const log: ActivityLog = {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      itemId: `department:${targetOption.id}`,
      itemName: departmentName,
      action: 'deleted',
      actor: actorEmail,
      timestamp: new Date().toISOString(),
      details: '[department-option] Removed from department catalog.',
    };

    await request<ActivityLog>('/activityLogs', {
      method: 'POST',
      body: JSON.stringify(log),
    }).catch(() => undefined);
  }
}

export async function createAdminUser(
  input: AdminUserCreateInput,
  actingUserEmail?: string
): Promise<AdminUserCreateResult> {
  const records = await fetchAllUsers();
  const acting = getActingUserContext(records, actingUserEmail);
  const requestedOrgRole = normalizeOrgRole(input.orgRole);

  if (!isAdminRole(acting.role)) {
    throw new Error('Only admin-level accounts can create users.');
  }

  if (input.role === 'super_admin') {
    throw new Error('Super admin accounts must be provisioned manually.');
  }

  if (input.role === 'admin' && !canCreateOrPromoteAdmin(acting.role)) {
    throw new Error('Only super admins can create admin accounts.');
  }

  if (typeof input.orgRole === 'string' && !requestedOrgRole) {
    throw new Error('Choose a valid organization role.');
  }

  if (requestedOrgRole === 'admin') {
    throw new Error('Use role=admin to create an admin account.');
  }

  const email = normalizeEmail(input.email);
  const normalizedDepartment = normalizeDepartment(input.department);
  const isDeptHeadAccount = requestedOrgRole === 'dept_head';

  if (hasEmailCollision(records, email)) {
    throw new Error('Email already exists. Use a different email address.');
  }

  if (isDeptHeadAccount && !normalizedDepartment) {
    throw new Error('Department is required for department head accounts.');
  }

  if (isDeptHeadAccount) {
    const existingHead = findActiveDepartmentHeadByDepartment(records, normalizedDepartment);
    if (existingHead) {
      throw new Error(
        `Department "${normalizedDepartment}" already has an active department head (${describeUserDisplay(
          existingHead
        )}).`
      );
    }
  }

  const name = input.name.trim() || fallbackNameFromEmail(email);
  const delegatedPermissions = normalizeDelegatedArchivePermissions(input);
  const targetRole = resolveProvisionTargetRole(input.role, requestedOrgRole);
  const provisionedAuth = await provisionAuthUser({
    email,
    password: input.password,
    name,
    targetRole,
    department: normalizedDepartment,
    photoUrl: input.photoUrl,
    departmentHeadUserId: input.departmentHeadUserId,
    departmentHeadEmail: input.departmentHeadEmail,
    departmentHeadName: input.departmentHeadName,
    departmentHeadAssignedAt: input.departmentHeadAssignedAt,
    deptHeadAccessMode: delegatedPermissions.deptHeadAccessMode,
    deptHeadCanRename: delegatedPermissions.deptHeadCanRename,
    deptHeadCanDelete: delegatedPermissions.deptHeadCanDelete,
    actingUserEmail: acting.email,
  });

  const autoAssignedHead =
    !isDeptHeadAccount && targetRole === 'employee' && normalizedDepartment
      ? findActiveDepartmentHeadByDepartment(records, normalizedDepartment)
      : null;

  const normalizedDepartmentHeadEmail = normalizeEmail(String(input.departmentHeadEmail || ''));
  const resolvedDepartmentHeadUserId =
    (typeof input.departmentHeadUserId === 'string' && input.departmentHeadUserId.trim()) ||
    (autoAssignedHead ? String(autoAssignedHead.id || '') : '') ||
    undefined;
  const resolvedDepartmentHeadEmail =
    normalizedDepartmentHeadEmail ||
    (autoAssignedHead ? normalizeEmail(String(autoAssignedHead.email || '')) : '') ||
    undefined;
  const resolvedDepartmentHeadName =
    (typeof input.departmentHeadName === 'string' && input.departmentHeadName.trim()) ||
    (autoAssignedHead ? describeUserDisplay(autoAssignedHead) : '') ||
    undefined;
  const resolvedDepartmentHeadAssignedAt =
    (typeof input.departmentHeadAssignedAt === 'string' && input.departmentHeadAssignedAt.trim()) ||
    (autoAssignedHead ? new Date().toISOString() : '') ||
    undefined;

  const payload: DbUserRecord = {
    id: provisionedAuth.authUserId,
    email,
    name,
    department: normalizedDepartment,
    role: normalizeRole(input.role),
    orgRole:
      requestedOrgRole || (normalizeRole(input.role) === 'admin' ? null : 'employee'),
    photoUrl: input.photoUrl,
    departmentHeadUserId: isDeptHeadAccount ? null : resolvedDepartmentHeadUserId,
    departmentHeadEmail: isDeptHeadAccount ? null : resolvedDepartmentHeadEmail,
    departmentHeadName: isDeptHeadAccount ? null : resolvedDepartmentHeadName,
    departmentHeadAssignedAt: isDeptHeadAccount ? null : resolvedDepartmentHeadAssignedAt,
    deptHeadAccessMode:
      !isDeptHeadAccount && targetRole === 'employee'
        ? delegatedPermissions.deptHeadAccessMode
        : null,
    deptHeadCanRename:
      !isDeptHeadAccount && targetRole === 'employee' ? delegatedPermissions.deptHeadCanRename : null,
    deptHeadCanDelete:
      !isDeptHeadAccount && targetRole === 'employee' ? delegatedPermissions.deptHeadCanDelete : null,
    createdAt: new Date().toISOString(),
  };

  let created: DbUserRecord;
  try {
    created = await request<DbUserRecord>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (error) {
    if (isMissingDeptHeadAccessModeColumnError(error)) {
      throw createDeptHeadAccessModeMigrationError();
    }

    throw error;
  }

  let reassignedEmployeeCount = 0;
  if (isDeptHeadAccount) {
    reassignedEmployeeCount = await reassignDepartmentEmployeesToHead(records, created);
  }

  if (acting.email) {
    await logAdminAuditActivity({
      actorEmail: acting.email,
      targetUser: created,
      details: `Created account with role ${normalizeRole(created.role, created.orgRole)}.${
        reassignedEmployeeCount > 0
          ? ` Reassigned ${reassignedEmployeeCount} employee account${
              reassignedEmployeeCount === 1 ? '' : 's'
            } to this department head.`
          : ''
      }${provisionedAuth.requiresEmailConfirmation ? ' Email confirmation pending.' : ''}`,
      action: 'created',
    });
  }

  return {
    user: toAdminUser(created),
    requiresEmailConfirmation: provisionedAuth.requiresEmailConfirmation,
  };
}

export async function updateAdminUser(
  id: string,
  updates: AdminUserUpdateInput,
  actingUserEmail?: string
): Promise<AdminUser> {
  const records = await fetchAllUsers();
  const target = findUserById(records, id);
  const acting = getActingUserContext(records, actingUserEmail);
  const requestedOrgRole = normalizeOrgRole(updates.orgRole);
  const requestedDeptHeadAccessMode = normalizeDeptHeadAccessMode(updates.deptHeadAccessMode);

  if (!target) {
    throw new Error('User not found.');
  }

  if (!isAdminRole(acting.role)) {
    throw new Error('Only admin-level accounts can update users.');
  }

  const normalizedEmail = updates.email ? normalizeEmail(updates.email) : normalizeEmail(target.email);

  if (hasEmailCollision(records, normalizedEmail, id)) {
    throw new Error('Email already exists. Use a different email address.');
  }

  const currentRole = normalizeRole(target.role, target.orgRole);
  const nextRole = updates.role ? normalizeRole(updates.role, updates.orgRole) : currentRole;
  const currentOrgRole = normalizeOrgRole(target.orgRole);
  const nextOrgRole = typeof updates.orgRole === 'string' ? requestedOrgRole : currentOrgRole;
  const nextDepartment =
    typeof updates.department === 'string'
      ? normalizeDepartment(updates.department)
      : normalizeDepartment(target.department);
  const nextIsDeptHeadAccount = nextRole === 'user' && nextOrgRole === 'dept_head';
  const isActingUser =
    acting.email && normalizeEmail(target.email) === normalizeEmail(acting.email);

  if (!canManageTargetAccount(acting.role, currentRole)) {
    throw new Error('Only super admins can manage super admin accounts.');
  }

  if (updates.role === 'super_admin' && currentRole !== 'super_admin') {
    throw new Error('Super admin accounts must be provisioned manually.');
  }

  if (typeof updates.orgRole === 'string' && !requestedOrgRole) {
    throw new Error('Choose a valid organization role.');
  }

  if (requestedOrgRole === 'admin') {
    throw new Error('Use account role to manage admin access.');
  }

  if (typeof updates.deptHeadAccessMode === 'string' && !requestedDeptHeadAccessMode) {
    throw new Error('Choose a valid department access mode.');
  }

  if (nextIsDeptHeadAccount && !nextDepartment) {
    throw new Error('Department is required for department head accounts.');
  }

  if (nextIsDeptHeadAccount) {
    const conflictingHead = findActiveDepartmentHeadByDepartment(records, nextDepartment, {
      excludeUserId: id,
    });

    if (conflictingHead) {
      throw new Error(
        `Department "${nextDepartment}" already has an active department head (${describeUserDisplay(
          conflictingHead
        )}).`
      );
    }
  }

  if (updates.role && currentRole !== nextRole && !canCreateOrPromoteAdmin(acting.role)) {
    throw new Error('Only super admins can change account roles.');
  }

  if (nextRole === 'admin' && currentRole !== 'admin' && !canCreateOrPromoteAdmin(acting.role)) {
    throw new Error('Only super admins can promote users to admin.');
  }

  if (currentRole === 'super_admin' && nextRole !== 'super_admin') {
    if (countSuperAdmins(records) <= 1) {
      throw new Error('At least one super admin account is required.');
    }

    if (isActingUser) {
      throw new Error('You cannot remove your own super admin role.');
    }
  }

  if (currentRole === 'admin' && nextRole !== 'admin' && isActingUser) {
    throw new Error('You cannot remove your own admin role.');
  }

  const patchPayload: Partial<DbUserRecord> = {
    email: normalizedEmail,
    name: updates.name ? updates.name.trim() || fallbackNameFromEmail(normalizedEmail) : target.name,
    department: nextDepartment,
    role: nextRole,
  };

  if (typeof updates.orgRole === 'string') {
    patchPayload.orgRole = requestedOrgRole;
  } else if (updates.role) {
    if (nextRole === 'admin') {
      patchPayload.orgRole = null;
    } else if (nextRole === 'super_admin') {
      patchPayload.orgRole = null;
    } else if (normalizeOrgRole(target.orgRole) === 'admin') {
      patchPayload.orgRole = 'employee';
    }
  }

  if (nextIsDeptHeadAccount) {
    patchPayload.departmentHeadUserId = null;
    patchPayload.departmentHeadEmail = null;
    patchPayload.departmentHeadName = null;
    patchPayload.departmentHeadAssignedAt = null;
    patchPayload.deptHeadAccessMode = null;
    patchPayload.deptHeadCanRename = null;
    patchPayload.deptHeadCanDelete = null;
  }

  if (typeof updates.photoUrl === 'string') {
    patchPayload.photoUrl = updates.photoUrl;
  }

  if (!nextIsDeptHeadAccount && typeof updates.departmentHeadUserId === 'string') {
    patchPayload.departmentHeadUserId = updates.departmentHeadUserId;
  }

  if (!nextIsDeptHeadAccount && typeof updates.departmentHeadEmail === 'string') {
    patchPayload.departmentHeadEmail = normalizeEmail(updates.departmentHeadEmail);
  }

  if (!nextIsDeptHeadAccount && typeof updates.departmentHeadName === 'string') {
    patchPayload.departmentHeadName = updates.departmentHeadName;
  }

  if (!nextIsDeptHeadAccount && typeof updates.departmentHeadAssignedAt === 'string') {
    patchPayload.departmentHeadAssignedAt = updates.departmentHeadAssignedAt;
  }

  if (nextRole === 'user' && nextOrgRole === 'employee') {
    const delegatedPermissions = normalizeDelegatedArchivePermissions({
      deptHeadAccessMode:
        typeof updates.deptHeadAccessMode === 'string' ? requestedDeptHeadAccessMode : target.deptHeadAccessMode,
      deptHeadCanRename:
        typeof updates.deptHeadCanRename === 'boolean' ? updates.deptHeadCanRename : target.deptHeadCanRename,
      deptHeadCanDelete:
        typeof updates.deptHeadCanDelete === 'boolean' ? updates.deptHeadCanDelete : target.deptHeadCanDelete,
    });

    if (
      typeof updates.deptHeadAccessMode === 'string' ||
      typeof updates.deptHeadCanRename === 'boolean' ||
      typeof updates.deptHeadCanDelete === 'boolean'
    ) {
      patchPayload.deptHeadAccessMode = delegatedPermissions.deptHeadAccessMode;
      patchPayload.deptHeadCanRename = delegatedPermissions.deptHeadCanRename;
      patchPayload.deptHeadCanDelete = delegatedPermissions.deptHeadCanDelete;
    }
  } else {
    patchPayload.deptHeadAccessMode = null;
    patchPayload.deptHeadCanRename = null;
    patchPayload.deptHeadCanDelete = null;
  }

  if (typeof updates.password === 'string' && updates.password.trim().length > 0) {
    throw new Error('Admin password changes are not supported from this panel yet. Ask the user to use Forgot Password.');
  }

  let updated: DbUserRecord;
  try {
    updated = await request<DbUserRecord>(`/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patchPayload),
    });
  } catch (error) {
    if (isMissingDeptHeadAccessModeColumnError(error)) {
      throw createDeptHeadAccessModeMigrationError();
    }

    throw error;
  }

  let reassignedEmployeeCount = 0;
  if (nextIsDeptHeadAccount) {
    reassignedEmployeeCount = await reassignDepartmentEmployeesToHead(records, updated);
  }

  if (acting.email) {
    const detailsParts: string[] = ['Updated account profile'];
    if (currentRole !== nextRole) {
      detailsParts.push(`role ${currentRole} -> ${nextRole}`);
    }
    if (normalizeEmail(target.email) !== normalizedEmail) {
      detailsParts.push('email changed');
    }
    if (reassignedEmployeeCount > 0) {
      detailsParts.push(
        `reassigned ${reassignedEmployeeCount} employee account${
          reassignedEmployeeCount === 1 ? '' : 's'
        } to this department head`
      );
    }

    await logAdminAuditActivity({
      actorEmail: acting.email,
      targetUser: updated,
      details: detailsParts.join('; ') + '.',
      action: 'modified',
    });
  }

  return toAdminUser(updated);
}

export async function setDeptHeadManagedUserDelegatedPermissions(
  id: string,
  permissions: {
    deptHeadAccessMode: DeptHeadAccessMode;
    deptHeadCanRename?: boolean;
    deptHeadCanDelete?: boolean;
  },
  actingUserEmail?: string
): Promise<AdminUser> {
  const records = await fetchAllUsers();
  const target = findUserById(records, id);
  const acting = getActingUserContext(records, actingUserEmail);
  const normalizedMode = normalizeDeptHeadAccessMode(permissions.deptHeadAccessMode);

  if (!normalizedMode) {
    throw new Error('Choose a valid department access mode.');
  }

  const delegatedPermissions = normalizeDelegatedArchivePermissions({
    deptHeadAccessMode: normalizedMode,
    deptHeadCanRename: permissions.deptHeadCanRename,
    deptHeadCanDelete: permissions.deptHeadCanDelete,
  });

  if (!target) {
    throw new Error('User not found.');
  }

  if (!acting.record || normalizeOrgRole(acting.record.orgRole) !== 'dept_head') {
    throw new Error('Only department heads can update delegated access.');
  }

  const targetRole = normalizeRole(target.role, target.orgRole);
  const targetOrgRole = normalizeOrgRole(target.orgRole) || 'employee';
  if (targetRole !== 'user' || targetOrgRole !== 'employee') {
    if (targetOrgRole === 'bac_secretariat') {
      throw new Error('BAC Secretariat accounts already use their own role permissions and cannot be changed with delegated department access.');
    }

    throw new Error('Only assigned employee accounts can receive delegated access.');
  }

  const actingId = String(acting.record.id || '').trim();
  const actingEmail = normalizeEmail(acting.record.email || '');
  const assignedHeadId = String(target.departmentHeadUserId || '').trim();
  const assignedHeadEmail = normalizeEmail(String(target.departmentHeadEmail || ''));
  const isAssignedToActingHead =
    (actingId && assignedHeadId === actingId) || (actingEmail && assignedHeadEmail === actingEmail);

  if (!isAssignedToActingHead) {
    throw new Error('You can only update employees assigned under your department.');
  }

  let updated: DbUserRecord;
  try {
    updated = await request<DbUserRecord>(`/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        deptHeadAccessMode: delegatedPermissions.deptHeadAccessMode,
        deptHeadCanRename: delegatedPermissions.deptHeadCanRename,
        deptHeadCanDelete: delegatedPermissions.deptHeadCanDelete,
      }),
    });
  } catch (error) {
    if (isMissingDeptHeadAccessModeColumnError(error)) {
      throw createDeptHeadAccessModeMigrationError();
    }

    throw error;
  }

  await Promise.all([
    logAdminAuditActivity({
      actorEmail: acting.record.email,
      targetUser: updated,
      details: `Updated department archive access to ${describeDelegatedArchivePermissions(
        delegatedPermissions
      )}.`,
      action: 'modified',
    }),
    notifyDeptHeadDelegatedPermissionsChange({
      actorEmail: acting.record.email,
      targetUser: updated,
      ...delegatedPermissions,
    }),
    notifyAdminAccountsOfDeptHeadDelegatedPermissionsChange({
      records,
      actorEmail: acting.record.email,
      actorName: acting.record.name,
      targetUser: updated,
      ...delegatedPermissions,
    }),
  ]);

  return toAdminUser(updated);
}

export async function deleteAdminUser(id: string, actingUserEmail?: string): Promise<void> {
  const records = await fetchAllUsers();
  const target = findUserById(records, id);
  const acting = getActingUserContext(records, actingUserEmail);

  if (!target) {
    return;
  }

  if (!isAdminRole(acting.role)) {
    throw new Error('Only admin-level accounts can delete users.');
  }

  const targetRole = normalizeRole(target.role, target.orgRole);
  const isActingUser =
    acting.email && normalizeEmail(target.email) === normalizeEmail(acting.email);

  if (isActingUser) {
    throw new Error('You cannot delete your own account.');
  }

  if (!canManageTargetAccount(acting.role, targetRole)) {
    throw new Error('Only super admins can delete super admin accounts.');
  }

  if (targetRole === 'super_admin' && countSuperAdmins(records) <= 1) {
    throw new Error('At least one super admin account is required.');
  }

  await request<void>(`/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

  if (acting.email) {
    await logAdminAuditActivity({
      actorEmail: acting.email,
      targetUser: target,
      details: 'Deleted account.',
      action: 'deleted',
    });
  }
}

function ensureBulkSuspensionSafety(
  records: DbUserRecord[],
  targetIds: Set<string>,
  actingRole: UserRole,
  actingUserEmail?: string
): void {
  if (targetIds.size === 0) {
    return;
  }

  if (actingUserEmail) {
    const normalizedActingEmail = normalizeEmail(actingUserEmail);
    const isSelfIncluded = records.some(
      (candidate) =>
        normalizeEmail(candidate.email) === normalizedActingEmail &&
        targetIds.has(String(candidate.id ?? ''))
    );

    if (isSelfIncluded) {
      throw new Error('You cannot suspend your own account.');
    }
  }

  if (actingRole !== 'super_admin') {
    const includesSuperAdmin = records.some((candidate) => {
      if (!targetIds.has(String(candidate.id ?? ''))) {
        return false;
      }

      return normalizeRole(candidate.role, candidate.orgRole) === 'super_admin';
    });

    if (includesSuperAdmin) {
      throw new Error('Only super admins can suspend super admin accounts.');
    }
  }

  const remainingActiveSuperAdmins = records.filter((candidate) => {
    if (normalizeRole(candidate.role, candidate.orgRole) !== 'super_admin') {
      return false;
    }

    const isTarget = targetIds.has(String(candidate.id ?? ''));
    const willBeSuspended = isTarget ? true : isSuspendedUser(candidate);
    return !willBeSuspended;
  });

  if (remainingActiveSuperAdmins.length === 0) {
    throw new Error('At least one active super admin account must remain unsuspended.');
  }

  const remainingActivePrivileged = records.filter((candidate) => {
    const role = normalizeRole(candidate.role, candidate.orgRole);
    if (!isAdminRole(role)) {
      return false;
    }

    const isTarget = targetIds.has(String(candidate.id ?? ''));
    const willBeSuspended = isTarget ? true : isSuspendedUser(candidate);
    return !willBeSuspended;
  });

  if (remainingActivePrivileged.length === 0) {
    throw new Error('At least one active privileged account must remain unsuspended.');
  }
}

export async function setAdminUsersSuspended(
  userIds: string[],
  suspended: boolean,
  actingUserEmail?: string
): Promise<{ updated: number; skipped: number; users: AdminUser[] }> {
  const targetIds = Array.from(new Set(userIds.map((value) => value.trim()).filter(Boolean)));
  if (targetIds.length === 0) {
    return { updated: 0, skipped: 0, users: [] };
  }

  const records = await fetchAllUsers();
  const acting = getActingUserContext(records, actingUserEmail);
  const targetIdSet = new Set(targetIds);

  if (!isAdminRole(acting.role)) {
    throw new Error('Only admin-level accounts can change suspension state.');
  }

  if (suspended) {
    ensureBulkSuspensionSafety(records, targetIdSet, acting.role, acting.email);
  }

  targetIds.forEach((targetId) => {
    const target = findUserById(records, targetId);
    if (!target) {
      return;
    }

    if (acting.email && normalizeEmail(target.email) === acting.email) {
      throw new Error('You cannot change your own suspension state.');
    }

    const targetRole = normalizeRole(target.role, target.orgRole);
    if (!canManageTargetAccount(acting.role, targetRole)) {
      throw new Error('Only super admins can modify super admin suspension state.');
    }
  });

  let updated = 0;
  let skipped = 0;
  const updatedUsers: AdminUser[] = [];

  for (const targetId of targetIds) {
    const target = findUserById(records, targetId);
    if (!target) {
      skipped += 1;
      continue;
    }

    const currentlySuspended = isSuspendedUser(target);
    if (currentlySuspended === suspended) {
      skipped += 1;
      continue;
    }

    const shouldStripDeptHeadRole =
      suspended && normalizeOrgRole(target.orgRole) === 'dept_head';

    const patchPayload: Partial<DbUserRecord> = {
      suspendedAt: suspended ? new Date().toISOString() : null,
    };

    if (shouldStripDeptHeadRole) {
      patchPayload.role = 'user';
      patchPayload.orgRole = 'employee';
      patchPayload.departmentHeadUserId = null;
      patchPayload.departmentHeadEmail = null;
      patchPayload.departmentHeadName = null;
      patchPayload.departmentHeadAssignedAt = null;
    }

    const updatedRecord = await request<DbUserRecord>(`/users/${encodeURIComponent(targetId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patchPayload),
    });

    const targetRecordIndex = records.findIndex((candidate) => String(candidate.id || '') === targetId);
    if (targetRecordIndex >= 0) {
      records[targetRecordIndex] = {
        ...records[targetRecordIndex],
        ...updatedRecord,
      };
    }

    if (shouldStripDeptHeadRole) {
      const strippedHeadId = String(target.id || '').trim();
      const strippedHeadEmail = normalizeEmail(String(target.email || ''));

      const dependentUsers = records.filter((candidate) => {
        if (String(candidate.id || '').trim() === targetId) {
          return false;
        }

        const assignedHeadId = String(candidate.departmentHeadUserId || '').trim();
        const assignedHeadEmail = normalizeEmail(String(candidate.departmentHeadEmail || ''));

        return Boolean(
          (strippedHeadId && assignedHeadId === strippedHeadId) ||
            (strippedHeadEmail && assignedHeadEmail === strippedHeadEmail)
        );
      });

      for (const dependentUser of dependentUsers) {
        const replacementHead = findActiveDepartmentHeadByDepartment(
          records,
          normalizeDepartment(dependentUser.department),
          {
            excludeUserId: targetId,
          }
        );

        const dependentPatch: Partial<DbUserRecord> = replacementHead
          ? {
              departmentHeadUserId: String(replacementHead.id || ''),
              departmentHeadEmail: normalizeEmail(String(replacementHead.email || '')),
              departmentHeadName: describeUserDisplay(replacementHead),
              departmentHeadAssignedAt: new Date().toISOString(),
            }
          : {
              departmentHeadUserId: null,
              departmentHeadEmail: null,
              departmentHeadName: null,
              departmentHeadAssignedAt: null,
            };

        const dependentId = String(dependentUser.id || '').trim();
        if (!dependentId) {
          continue;
        }

        const updatedDependent = await request<DbUserRecord>(`/users/${encodeURIComponent(dependentId)}`, {
          method: 'PATCH',
          body: JSON.stringify(dependentPatch),
        });

        const dependentIndex = records.findIndex(
          (candidate) => String(candidate.id || '').trim() === dependentId
        );
        if (dependentIndex >= 0) {
          records[dependentIndex] = {
            ...records[dependentIndex],
            ...updatedDependent,
          };
        }
      }
    }

    if (acting.email) {
      await logAdminAuditActivity({
        actorEmail: acting.email,
        targetUser: updatedRecord,
        details:
          suspended
            ? shouldStripDeptHeadRole
              ? 'Suspended account and removed department head role.'
              : 'Suspended account.'
            : 'Reactivated account.',
        action: 'modified',
      });

      await notifyDepartmentHeadOfSuspensionChange({
        records,
        targetUser: updatedRecord,
        actingEmail: acting.email,
        actingName: acting.record?.name,
        suspended,
      });
    }

    updatedUsers.push(toAdminUser(updatedRecord));
    updated += 1;
  }

  return {
    updated,
    skipped,
    users: updatedUsers,
  };
}

export async function setAdminUserSuspended(
  id: string,
  suspended: boolean,
  actingUserEmail?: string
): Promise<AdminUser | null> {
  const result = await setAdminUsersSuspended([id], suspended, actingUserEmail);
  return result.users[0] || null;
}

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const [usersPayload, rawItemsPayload, activityLogsPayload] = await Promise.all([
    fetchAllUsers(),
    request<AdminApiItemRecord[]>('/items'),
    request<ActivityLog[]>('/activityLogs'),
  ]);
  const itemsPayload = Array.isArray(rawItemsPayload)
    ? rawItemsPayload.map((item) => normalizeAdminItem((item || {}) as AdminApiItemRecord))
    : [];
  const viewerEmail = normalizeEmail(getCurrentUser());
  const viewerRecord = findUserByEmail(usersPayload, viewerEmail);
  const viewerRole = viewerRecord
    ? normalizeRole(viewerRecord.role, viewerRecord.orgRole)
    : ('user' as UserRole);
  const viewerOrgRole = normalizeOrgRole(viewerRecord?.orgRole);
  const viewerId = viewerRecord?.id !== undefined && viewerRecord?.id !== null ? String(viewerRecord.id) : '';

  const allUsers = usersPayload.map(toAdminUser);
  const users = allUsers.filter((candidate) => {
    if (viewerRole === 'super_admin') {
      return true;
    }

    if (viewerRole === 'admin') {
      return candidate.role !== 'super_admin';
    }

    const candidateEmail = normalizeEmail(candidate.email);
    if (candidateEmail === viewerEmail) {
      return true;
    }

    if (viewerOrgRole !== 'dept_head') {
      return false;
    }

    if (candidate.role !== 'user' || candidate.orgRole === 'dept_head') {
      return false;
    }

    const assignedHeadId = String(candidate.departmentHeadUserId || '').trim();
    const assignedHeadEmail = normalizeEmail(String(candidate.departmentHeadEmail || ''));

    return (viewerId && assignedHeadId === viewerId) || assignedHeadEmail === viewerEmail;
  });

  const scopedEmailSet = new Set(users.map((candidate) => normalizeEmail(candidate.email)));
  const userByEmail = new Map(usersPayload.map((record) => [normalizeEmail(record.email), record]));

  const visibleActivityLogs = activityLogsPayload.filter((log) => {
    const actorEmail = normalizeEmail(log.actor || '');
    const actorRecord = userByEmail.get(actorEmail);
    const actorRole = actorRecord
      ? normalizeRole(actorRecord.role, actorRecord.orgRole)
      : ('user' as UserRole);

    if (viewerRole === 'super_admin') {
      return true;
    }

    if (viewerRole === 'admin') {
      return actorRole === 'user';
    }

    if (viewerOrgRole === 'dept_head') {
      if (actorEmail === viewerEmail) {
        return true;
      }

      if (!actorRecord) {
        return false;
      }

      const actorOrgRole = normalizeOrgRole(actorRecord.orgRole) || 'employee';
      if (actorRole !== 'user' || actorOrgRole !== 'employee') {
        return false;
      }

      const assignedHeadId = String(actorRecord.departmentHeadUserId || '').trim();
      const assignedHeadEmail = normalizeEmail(String(actorRecord.departmentHeadEmail || ''));
      return (viewerId && assignedHeadId === viewerId) || assignedHeadEmail === viewerEmail;
    }

    return actorEmail === viewerEmail;
  });

  const shouldScopeItems = viewerRole !== 'super_admin' && viewerRole !== 'admin';
  const activeItems = itemsPayload.filter(
    (item) => !item.deletedAt && (!shouldScopeItems || scopedEmailSet.has(normalizeEmail(item.owner)))
  );
  const trashedItems = itemsPayload.filter(
    (item) => Boolean(item.deletedAt) && (!shouldScopeItems || scopedEmailSet.has(normalizeEmail(item.owner)))
  );

  const activeFiles = activeItems.filter((item) => item.type === 'file').length;
  const activeFolders = activeItems.filter((item) => item.type === 'folder').length;

  const personalBytes = sumFileBytes(activeItems);
  const totalBytes = personalBytes;
  const trashedBytes = sumFileBytes(trashedItems);

  const now = Date.now();
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
  const newUsers30d = users.filter((candidate) => {
    if (!candidate.createdAt) {
      return false;
    }

    const createdAt = new Date(candidate.createdAt).getTime();
    if (Number.isNaN(createdAt)) {
      return false;
    }

    return now - createdAt <= THIRTY_DAYS_MS;
  }).length;

  const recentActivity = [...visibleActivityLogs]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 24);

  const actionCounts = recentActivity.reduce<Record<string, number>>((acc, log) => {
    acc[log.action] = (acc[log.action] || 0) + 1;
    return acc;
  }, {});

  const totalActions = Object.values(actionCounts).reduce((sum, count) => sum + count, 0);
  const activityBreakdown: ActivityBreakdownMetric[] = Object.entries(actionCounts)
    .sort(([, left], [, right]) => right - left)
    .slice(0, 6)
    .map(([action, count]) => ({
      action,
      count,
      percentage: totalActions === 0 ? 0 : Math.round((count / totalActions) * 100),
    }));

  const labels = getLastNDaysLabels(7);
  const countsByDay = recentActivity.reduce<Record<string, number>>((acc, log) => {
    const timestamp = new Date(log.timestamp).getTime();
    if (Number.isNaN(timestamp)) {
      return acc;
    }

    const key = new Date(timestamp).toISOString().slice(0, 10);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const dailyActivity: DailyActivityPoint[] = labels.map((entry) => ({
    label: entry.label,
    count: countsByDay[entry.key] || 0,
  }));

  const topSharedItems: TopSharedItem[] = [...activeItems]
    .filter((item) => item.sharedWith.length > 0)
    .sort((a, b) => b.sharedWith.length - a.sharedWith.length)
    .slice(0, 6)
    .map((item) => ({
      id: item.id,
      name: item.name,
      owner: item.owner,
      type: item.type,
      sharedCount: item.sharedWith.length,
    }));

  const userInsights = users.reduce<Record<string, AdminUserInsight>>((acc, account) => {
    const normalizedEmail = normalizeEmail(account.email);

    const ownedPersonalFiles: AdminUserOwnedFile[] = activeItems
      .filter((item) => normalizeEmail(item.owner) === normalizedEmail)
      .filter(isFileItem)
      .map((file) => ({
        id: file.id,
        name: file.name,
        size: file.size,
        modifiedAt: file.modifiedAt,
        source: 'personal',
      }));

    const filesOwned = [...ownedPersonalFiles]
      .sort((left, right) => new Date(right.modifiedAt).getTime() - new Date(left.modifiedAt).getTime())
      .slice(0, 12);

    const foldersOwnedCount = activeItems.filter(
      (item) => normalizeEmail(item.owner) === normalizedEmail && item.type === 'folder'
    ).length;

    const totalOwnedBytes = [...ownedPersonalFiles].reduce(
      (sum, file) => sum + file.size,
      0
    );

    const userActivity = visibleActivityLogs
      .filter((log) => normalizeEmail(log.actor) === normalizedEmail)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    acc[account.id] = {
      userId: account.id,
      email: account.email,
      filesOwnedCount: ownedPersonalFiles.length,
      foldersOwnedCount,
      totalOwnedBytes,
      ownedFiles: filesOwned,
      recentActivity: userActivity.slice(0, 12),
    };

    return acc;
  }, {});

  const adminUsers = users.filter((candidate) => isAdminRole(candidate.role)).length;

  return {
    users,
    userInsights,
    recentActivity,
    activityBreakdown,
    dailyActivity,
    topSharedItems,
    storage: {
      totalBytes,
      personalBytes,
      trashedBytes,
    },
    kpis: {
      totalUsers: users.length,
      adminUsers,
      newUsers30d,
      activeFiles,
      activeFolders,
      trashedItems: trashedItems.length,
      storageBytes: totalBytes,
    },
  };
}
