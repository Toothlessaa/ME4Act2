import type { Item } from '../file/Item';
import type { ShareLinkTargetType } from './ShareLinkTargetType';

export interface CreateSecureShareLinkInput {
  item: Item;
  targetType?: ShareLinkTargetType;
  expiresInDays?: number | null;
  password?: string;
  allowDownload?: boolean;
  requireSignIn?: boolean;
  maxViews?: number | null;
}
