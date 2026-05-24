import type { QrInvite } from './QrInvite';

export interface CreateQrInviteResult {
  invite: QrInvite;
  qrValue: string;
}
