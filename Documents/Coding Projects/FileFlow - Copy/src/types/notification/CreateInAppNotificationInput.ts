import type { InAppNotificationType } from './InAppNotificationType';

export interface CreateInAppNotificationInput {
  recipientEmail: string;
  actorEmail?: string;
  type: InAppNotificationType;
  title: string;
  message: string;
  itemId?: string;
  itemName?: string;
  metadata?: Record<string, string | number | boolean | null>;
}
