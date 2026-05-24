import type { OrgRole } from './OrgRole';
import type { QrInviteType } from './QrInviteType';

export interface CreateQrInviteInput {
  inviteType: QrInviteType;
  expiresInMinutes?: number;
  oneTime?: boolean;
  role?: OrgRole;
  note?: string;
}
