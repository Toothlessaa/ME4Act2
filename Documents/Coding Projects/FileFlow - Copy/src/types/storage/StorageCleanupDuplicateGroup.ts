import type { StorageCleanupCandidate } from './StorageCleanupCandidate';

export interface StorageCleanupDuplicateGroup {
  id: string;
  label: string;
  totalBytes: number;
  duplicateCount: number;
  items: StorageCleanupCandidate[];
}
