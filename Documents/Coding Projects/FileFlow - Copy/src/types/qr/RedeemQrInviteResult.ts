import type { OrgRole } from './OrgRole';
import type { QrInvite } from './QrInvite';

export interface RedeemQrInviteResult {
  invite: QrInvite;
  message: string;
  appliedOrgRole?: OrgRole;
  appliedDepartmentHeadEmail?: string;
}
