import type { StorageTypeUsage } from './StorageTypeUsage';

export interface UserStorageUsage {
  usedBytes: number;
  personalBytes: number;
  limitBytes: number;
  remainingBytes: number;
  usagePercentage: number;
  fileCount: number;
  largestType: StorageTypeUsage | null;
  typeBreakdown: StorageTypeUsage[];
}
