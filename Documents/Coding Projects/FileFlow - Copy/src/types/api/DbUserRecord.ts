import type { UserRole } from '../auth/UserRole';
import type { DeptHeadAccessMode } from '../auth/DeptHeadAccessMode';
import type { OrgRole } from '../qr/OrgRole';

export interface DbUserRecord {
  id?: string | number;
  email: string;
  name?: string;
  department?: string;
  photoUrl?: string;
  password?: string | null;
  passwordHash?: string;
  role?: UserRole | string;
  orgRole?: OrgRole | string | null;
  departmentHeadUserId?: string | null;
  departmentHeadEmail?: string | null;
  departmentHeadName?: string | null;
  departmentHeadAssignedAt?: string | null;
  deptHeadAccessMode?: DeptHeadAccessMode | null;
  deptHeadCanRename?: boolean | null;
  deptHeadCanDelete?: boolean | null;
  suspendedAt?: string | null;
  createdAt?: string;
}
