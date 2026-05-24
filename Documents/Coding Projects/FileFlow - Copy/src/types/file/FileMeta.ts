import type { BacDocumentMetadata } from './BacDocumentMetadata';

export interface FileMeta extends BacDocumentMetadata {
  name: string;
  size: number;
  mimeType: string;
  owner: string;
  description?: string;
  previewUri?: string;
}
