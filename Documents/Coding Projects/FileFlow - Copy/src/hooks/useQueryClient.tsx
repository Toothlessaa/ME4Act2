import { QueryClient, QueryClientProvider as TanStackQueryClientProvider } from '@tanstack/react-query';
import React, { type ReactNode, useMemo } from 'react';

const DEFAULT_STALE_TIME = 30 * 1000; // 30 seconds
const DEFAULT_CACHE_TIME = 5 * 60 * 1000; // 5 minutes

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: DEFAULT_STALE_TIME,
        gcTime: DEFAULT_CACHE_TIME,
        retry: 1,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
      },
    },
  });
}

let sharedQueryClient: QueryClient | null = null;

export function getQueryClient(): QueryClient {
  if (!sharedQueryClient) {
    sharedQueryClient = createQueryClient();
  }
  return sharedQueryClient;
}

type QueryClientProviderProps = {
  children: ReactNode;
};

export function QueryClientProvider({ children }: QueryClientProviderProps): React.ReactElement {
  const client = useMemo(() => getQueryClient(), []);

  return (
    <TanStackQueryClientProvider client={client}>
      {children}
    </TanStackQueryClientProvider>
  );
}

export { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
