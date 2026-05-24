import type { ItemType } from './ItemType';
import type { ShareEntry } from '../sharing/ShareEntry';
import type { BacDocumentMetadata } from './BacDocumentMetadata';

export interface BaseItem extends BacDocumentMetadata {
  id: string;
  parentId: string | null;
  name: string;
  description?: string;
  type: ItemType;
  owner: string;
  department?: string;
  createdAt: string;
  modifiedAt: string;
  sharedWith: ShareEntry[];
  starred?: boolean;
  deletedAt?: string;
}
