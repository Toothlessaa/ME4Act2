import type { Item } from '@/types/file';

export interface FilePreviewScreenProps {
  item: Item;
  onClose: () => void;
}
