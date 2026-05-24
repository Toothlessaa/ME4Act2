import type { ItemType } from '../file/ItemType';
import type { ShareLinkTargetType } from './ShareLinkTargetType';

export interface SecureShareLink {
  id: string;
  itemId: string;
  itemName: string;
  itemType: ItemType;
  targetType: ShareLinkTargetType;
  createdBy: string;
  token: string;
  tokenHash: string;
  passwordHash?: string;
  allowDownload: boolean;
  requireSignIn: boolean;
  maxViews?: number;
  viewCount: number;
  createdAt: string;
  expiresAt?: string;
  lastAccessedAt?: string;
  revokedAt?: string;
}
