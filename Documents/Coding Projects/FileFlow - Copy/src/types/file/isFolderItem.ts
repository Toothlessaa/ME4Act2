import type { FolderItem } from './FolderItem';
import type { Item } from './Item';

export function isFolderItem(item: Item): item is FolderItem {
  return item.type === 'folder';
}
