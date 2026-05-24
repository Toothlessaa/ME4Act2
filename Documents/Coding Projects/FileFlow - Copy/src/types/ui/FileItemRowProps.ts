import type { Item } from '@/types/file';

export interface FileItemRowProps {
  item: Item;
  isGrid?: boolean;
  isSelectionMode?: boolean;
  isSelected?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  onMenuPress?: () => void;
}
