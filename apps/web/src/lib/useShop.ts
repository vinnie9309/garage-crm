import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Shop } from '../api/types';
import { showError } from './errors';

/** The user's shop and its settings. */
export const useShop = () => useQuery({ queryKey: ['shop'], queryFn: () => api.get<Shop>('/shop') });

/** Whether the shop keeps stock; false until known, as for most shops. */
export const useKeepsStock = () => useShop().data?.keepsStock ?? false;

/** Turns stock tracking on or off (owner only). */
export function useSetKeepsStock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (keepsStock: boolean) => api.patch<Shop>('/shop', { keepsStock }),
    onSuccess: (shop) => {
      queryClient.setQueryData(['shop'], shop);
      queryClient.invalidateQueries({ queryKey: ['/parts'] });
    },
    onError: showError,
  });
}
