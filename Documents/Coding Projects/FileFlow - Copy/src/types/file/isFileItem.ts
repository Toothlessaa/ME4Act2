import type { FileItem } from './FileItem';
import type { Item } from './Item';

export function isFileItem(item: Item): item is FileItem {
  return item.type === 'file';
}
