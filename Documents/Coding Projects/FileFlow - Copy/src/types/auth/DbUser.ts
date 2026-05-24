import type { UserRole } from './UserRole';
import type { DeptHeadAccessMode } from './DeptHeadAccessMode';
import type { OrgRole } from '@/types/qr';

export interface DbUser {
  id?: string | number;
  email: string;
  name: string;
  department?: string;
  photoUrl?: string;
  password?: string | null;
  passwordHash?: string;
  role?: UserRole | string;
  orgRole?: OrgRole | string | null;
  departmentHeadUserId?: string;
  departmentHeadEmail?: string;
  departmentHeadName?: string;
  departmentHeadAssignedAt?: string;
  deptHeadAccessMode?: DeptHeadAccessMode | null;
  deptHeadCanRename?: boolean | null;
  deptHeadCanDelete?: boolean | null;
  suspendedAt?: string | null;
  createdAt?: string;
}
