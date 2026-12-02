import { useInfiniteQuery } from '@tanstack/react-query';
import { api, query } from '../api/client';
import type { Page } from '../api/types';

/**
 * A paginated list from the API. The API pages by cursor: each page says where
 * the next one starts (`nextCursor`), and "Load more" fetches it.
 */
export function useList<T>(path: string, params: Record<string, string | number | boolean | null | undefined> = {}) {
  const result = useInfiniteQuery({
    queryKey: [path, 'list', params],
    queryFn: ({ pageParam }) => api.get<Page<T>>(`${path}${query({ ...params, cursor: pageParam })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  return { ...result, items: result.data?.pages.flatMap((p) => p.items) ?? [] };
}
