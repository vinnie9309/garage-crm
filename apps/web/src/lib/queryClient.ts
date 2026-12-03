import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '../api/client';

/** The cache for everything loaded from the API. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retrying a 4xx (not found, forbidden, invalid) won't change the answer.
      retry: (failures, error) => !(error instanceof ApiError && error.status < 500) && failures < 2,
    },
  },
});
