import type { InAppNotificationType } from './InAppNotificationType';

export interface InAppNotification {
  id: string;
  recipientEmail: string;
  actorEmail?: string;
  type: InAppNotificationType;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  itemId?: string;
  itemName?: string;
  metadata?: Record<string, string | number | boolean | null>;
}
