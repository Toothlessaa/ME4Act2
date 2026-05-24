import type { StorageCleanupCandidate } from './StorageCleanupCandidate';
import type { StorageCleanupDuplicateGroup } from './StorageCleanupDuplicateGroup';

export interface StorageCleanupInsights {
  recoverableBytes: number;
  largestFiles: StorageCleanupCandidate[];
  duplicateGroups: StorageCleanupDuplicateGroup[];
  oldFiles: StorageCleanupCandidate[];
}
