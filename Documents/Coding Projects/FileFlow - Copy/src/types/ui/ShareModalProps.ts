import type { Item } from '@/types/file';

export interface ShareModalProps {
  visible: boolean;
  item: Item | null;
  onClose: () => void;
  onShareComplete: () => void;
}
