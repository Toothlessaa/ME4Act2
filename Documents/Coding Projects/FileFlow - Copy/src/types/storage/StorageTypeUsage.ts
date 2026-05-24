import type { StorageTypeId } from './StorageTypeId';

export interface StorageTypeUsage {
  id: StorageTypeId;
  label: string;
  bytes: number;
  fileCount: number;
  percentage: number;
}
