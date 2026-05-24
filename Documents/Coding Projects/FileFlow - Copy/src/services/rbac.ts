import type { DeptHeadAccessMode, UserRole } from '@/types/auth';
import type { OrgRole } from '@/types/qr';

type RoleLike = {
  role?: unknown;
  orgRole?: unknown;
  deptHeadAccessMode?: unknown;
  deptHeadCanRename?: unknown;
  deptHeadCanDelete?: unknown;
};

export function normalizeDeptHeadAccessMode(value: unknown): DeptHeadAccessMode | undefined {
  if (value === 'view_only' || value === 'uploader') {
    return value;
  }

  return undefined;
}

function hasDelegatedDeptHeadArchiveAccess(subject: RoleLike | null | undefined): boolean {
  const role = normalizeSystemRole(subject || {});
  const orgRole = normalizeOrgRole(subject?.orgRole) || 'employee';
  const accessMode = normalizeDeptHeadAccessMode(subject?.deptHeadAccessMode) || 'view_only';

  return role === 'user' && orgRole === 'employee' && accessMode === 'uploader';
}

export function normalizeDelegatedBoolean(value: unknown): boolean | undefined {
  if (value === true || value === false) {
    return value;
  }

  return undefined;
}

function hasDelegatedDeptHeadRenameAccess(subject: RoleLike | null | undefined): boolean {
  if (!hasDelegatedDeptHeadArchiveAccess(subject)) {
    return false;
  }

  return normalizeDelegatedBoolean(subject?.deptHeadCanRename) === true;
}

function hasDelegatedDeptHeadDeleteAccess(subject: RoleLike | null | undefined): boolean {
  if (!hasDelegatedDeptHeadArchiveAccess(subject)) {
    return false;
  }

  return normalizeDelegatedBoolean(subject?.deptHeadCanDelete) === true;
}

export function normalizeOrgRole(value: unknown): OrgRole | undefined {
  if (
    value === 'admin' ||
    value === 'dept_head' ||
    value === 'bac_secretariat' ||
    value === 'employee'
  ) {
    return value;
  }

  if (value === 'head_admin') {
    return 'dept_head';
  }

  if (value === 'registrar') {
    return 'employee';
  }

  return undefined;
}

export function normalizeSystemRole(input: {
  role?: unknown;
  orgRole?: unknown;
}): UserRole {
  if (input.role === 'super_admin') {
    return 'super_admin';
  }

  if (input.role === 'admin') {
    return 'admin';
  }

  const normalizedOrgRole = normalizeOrgRole(input.orgRole);
  if (normalizedOrgRole === 'admin') {
    return 'admin';
  }

  return 'user';
}

export function isAdminRole(role: UserRole): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function canUploadArchive(subject: RoleLike | null | undefined): boolean {
  const role = normalizeSystemRole(subject || {});
  if (isAdminRole(role)) {
    return true;
  }

  const orgRole = normalizeOrgRole(subject?.orgRole);
  return orgRole === 'dept_head' || orgRole === 'bac_secretariat' || hasDelegatedDeptHeadArchiveAccess(subject);
}

export function canCreateArchiveFolder(subject: RoleLike | null | undefined): boolean {
  return canUploadArchive(subject);
}

export function canManageArchive(subject: RoleLike | null | undefined): boolean {
  return canRenameArchive(subject) || canDeleteArchive(subject);
}

export function canRenameArchive(subject: RoleLike | null | undefined): boolean {
  const role = normalizeSystemRole(subject || {});
  if (isAdminRole(role)) {
    return true;
  }

  const orgRole = normalizeOrgRole(subject?.orgRole);
  return orgRole === 'dept_head' || orgRole === 'bac_secretariat' || hasDelegatedDeptHeadRenameAccess(subject);
}

export function canDeleteArchive(subject: RoleLike | null | undefined): boolean {
  const role = normalizeSystemRole(subject || {});
  if (isAdminRole(role)) {
    return true;
  }

  const orgRole = normalizeOrgRole(subject?.orgRole);
  return orgRole === 'dept_head' || orgRole === 'bac_secretariat' || hasDelegatedDeptHeadDeleteAccess(subject);
}

export function canShareArchive(subject: RoleLike | null | undefined): boolean {
  const role = normalizeSystemRole(subject || {});
  if (isAdminRole(role)) {
    return true;
  }

  const orgRole = normalizeOrgRole(subject?.orgRole);
  return orgRole === 'dept_head' || orgRole === 'bac_secretariat';
}

export function isReadOnlyArchiveUser(subject: RoleLike | null | undefined): boolean {
  return !canUploadArchive(subject) && !canManageArchive(subject);
}

export function canCreateOrPromoteAdmin(actorRole: UserRole): boolean {
  return actorRole === 'super_admin';
}

export function canManageTargetAccount(actorRole: UserRole, targetRole: UserRole): boolean {
  if (actorRole === 'super_admin') {
    return true;
  }

  if (actorRole === 'admin') {
    return targetRole !== 'super_admin';
  }

  return false;
}
