import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import * as api from '@/api/filesApi';
import type { Item } from '@/types/file';

export type FolderContentsData = {
  items: Item[];
  path: Item[];
};

export const FOLDER_CONTENTS_QUERY_KEY = 'folderContents';
export const FOLDER_PATH_QUERY_KEY = 'folderPath';

/** Cache duration for folder contents - 3 minutes */
export const DRIVE_FOLDER_CACHE_STALE_TIME_MS = 3 * 60 * 1000;

/**
 * React Query hook for fetching folder contents with caching.
 * Uses optimized DB-side filtering via listItemsByParent.
 */
export function useFolderContents(folderId: string | null) {
  const queryClient = useQueryClient();

  const {
    data: items,
    isLoading: isLoadingItems,
    error: itemsError,
    refetch: refetchItems,
  } = useQuery({
    queryKey: [FOLDER_CONTENTS_QUERY_KEY, folderId],
    queryFn: () => api.listItemsByParent(folderId),
    staleTime: DRIVE_FOLDER_CACHE_STALE_TIME_MS,
  });

  const {
    data: path,
    isLoading: isLoadingPath,
    error: pathError,
  } = useQuery({
    queryKey: [FOLDER_PATH_QUERY_KEY, folderId],
    queryFn: () => api.getFolderPathOptimized(folderId),
    staleTime: DRIVE_FOLDER_CACHE_STALE_TIME_MS,
    enabled: folderId !== null,
  });

  const invalidateFolder = useCallback(
    (targetFolderId?: string | null) => {
      const idToInvalidate = targetFolderId === undefined ? folderId : targetFolderId;
      queryClient.invalidateQueries({
        queryKey: [FOLDER_CONTENTS_QUERY_KEY, idToInvalidate],
      });
    },
    [queryClient, folderId]
  );

  const invalidateAllFolders = useCallback(() => {
    queryClient.invalidateQueries({
      queryKey: [FOLDER_CONTENTS_QUERY_KEY],
    });
  }, [queryClient]);

  const prefetchFolder = useCallback(
    async (targetFolderId: string | null) => {
      await queryClient.prefetchQuery({
        queryKey: [FOLDER_CONTENTS_QUERY_KEY, targetFolderId],
        queryFn: () => api.listItemsByParent(targetFolderId),
        staleTime: DRIVE_FOLDER_CACHE_STALE_TIME_MS,
      });
    },
    [queryClient]
  );

  return {
    items: items ?? [],
    path: path ?? [],
    isLoading: isLoadingItems || isLoadingPath,
    isLoadingItems,
    isLoadingPath,
    error: itemsError || pathError,
    refetch: refetchItems,
    invalidateFolder,
    invalidateAllFolders,
    prefetchFolder,
  };
}

/**
 * Prefetch folder contents on hover/focus for instant navigation
 */
export function usePrefetchFolder() {
  const queryClient = useQueryClient();

  return useCallback(
    (folderId: string | null) => {
      queryClient.prefetchQuery({
        queryKey: [FOLDER_CONTENTS_QUERY_KEY, folderId],
        queryFn: () => api.listItemsByParent(folderId),
        staleTime: DRIVE_FOLDER_CACHE_STALE_TIME_MS,
      });
    },
    [queryClient]
  );
}
