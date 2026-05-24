import type { StorageCleanupLocationType } from './StorageCleanupLocationType';

export interface StorageCleanupCandidate {
  id: string;
  name: string;
  size: number;
  extension: string;
  owner: string;
  modifiedAt: string;
  locationType: StorageCleanupLocationType;
}
