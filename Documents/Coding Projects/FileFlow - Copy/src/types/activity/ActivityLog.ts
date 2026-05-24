import type { ActivityAction } from './ActivityAction';

export interface ActivityLog {
  id: string;
  itemId: string;
  itemName: string;
  action: ActivityAction;
  actor: string;
  timestamp: string;
  details?: string;
}
