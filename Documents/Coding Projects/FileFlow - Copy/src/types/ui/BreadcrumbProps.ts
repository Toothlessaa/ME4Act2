import type { FolderItem } from '@/types/file';

export interface BreadcrumbProps {
  path: FolderItem[];
  onNavigate: (folderId: string | null) => void;
}
