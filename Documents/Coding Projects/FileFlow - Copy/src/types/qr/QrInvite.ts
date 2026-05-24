import type { OrgRole } from './OrgRole';
import type { QrInviteType } from './QrInviteType';

export interface QrInvite {
  id: string;
  token: string;
  tokenHash: string;
  signatureHash: string;
  inviteType: QrInviteType;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  oneTime: boolean;
  redeemCount: number;
  role?: OrgRole;
  departmentHeadUserId?: string;
  departmentHeadEmail?: string;
  departmentHeadName?: string;
  department?: string;
  note?: string;
  revokedAt?: string;
  redeemedAt?: string;
  redeemedBy?: string;
  lastRedeemedAt?: string;
}
