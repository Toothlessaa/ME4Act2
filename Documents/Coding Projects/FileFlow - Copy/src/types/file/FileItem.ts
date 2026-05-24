import type { BaseItem } from './BaseItem';

export interface FileItem extends BaseItem {
  type: 'file';
  mimeType: string;
  size: number;
  extension: string;
  previewUri?: string;
}
