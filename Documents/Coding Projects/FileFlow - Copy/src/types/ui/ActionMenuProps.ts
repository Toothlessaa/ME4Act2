import type { Item } from '@/types/file';

export interface ActionMenuProps {
  visible: boolean;
  item: Item | null;
  canRenameArchive?: boolean;
  canDeleteArchive?: boolean;
  canShareItems?: boolean;
  onClose: () => void;
  onRename: () => void;
  onMove: () => void;
  onShare: () => void;
  onToggleStar: () => void;
  onDelete: () => void;
  onViewDetails: () => void;
}
