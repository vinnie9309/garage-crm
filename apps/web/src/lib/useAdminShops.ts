import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { AdminShop } from '../api/types';
import { showError } from './errors';

const KEY = ['admin', 'shops'];

/** The approved shops, for the operator's Сервизи page. */
export function useAdminShops() {
  return useQuery({ queryKey: KEY, queryFn: () => api.get<AdminShop[]>('/admin/shops') });
}

/** Suspends or restores one shop, then refreshes the list. */
export function useShopAccess(onDone: (action: 'suspend' | 'restore', shop: AdminShop) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ action, shop }: { action: 'suspend' | 'restore'; shop: AdminShop }) =>
      api.post(`/admin/shops/${shop.shopId}/${action}`),
    onSuccess: (_, { action, shop }) => onDone(action, shop),
    onError: showError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
