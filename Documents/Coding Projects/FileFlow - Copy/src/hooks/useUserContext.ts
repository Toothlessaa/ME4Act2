import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { getCachedVisibilityContext, invalidateVisibilityContextCache } from '@/api/filesApi';

export const USER_CONTEXT_QUERY_KEY = 'userVisibilityContext';

/**
 * React Query hook for caching user visibility context.
 * This context includes current user info and all users for visibility checks.
 * Has a longer stale time since user context changes infrequently.
 */
export function useUserContext() {
  const queryClient = useQueryClient();

  const { data: context, isLoading, error, refetch } = useQuery({
    queryKey: [USER_CONTEXT_QUERY_KEY],
    queryFn: getCachedVisibilityContext,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });

  const invalidate = useCallback(() => {
    invalidateVisibilityContextCache();
    queryClient.invalidateQueries({
      queryKey: [USER_CONTEXT_QUERY_KEY],
    });
  }, [queryClient]);

  return {
    context,
    currentEmail: context?.currentEmail ?? null,
    currentRole: context?.currentRole ?? null,
    currentDepartment: context?.currentDepartment ?? null,
    isLoading,
    error,
    refetch,
    invalidate,
  };
}
