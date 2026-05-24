import type { UserRole } from './UserRole';
import type { DeptHeadAccessMode } from './DeptHeadAccessMode';
import type { OrgRole } from '@/types/qr';

export interface User {
  email: string;
  name: string;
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
}
