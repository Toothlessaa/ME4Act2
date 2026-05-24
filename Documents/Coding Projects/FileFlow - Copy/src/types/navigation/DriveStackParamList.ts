import type { Item } from '@/types/file';

export type DriveStackParamList = {
  DriveHome:
    | {
        view?: 'home' | 'drive' | 'starred';
      }
    | undefined;
  Folder: {
    folderId: string;
    folderName: string;
  };
  ItemDetails: { item: Item };
};
