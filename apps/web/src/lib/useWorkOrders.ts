import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, query } from '../api/client';
import type { Page, WorkOrderDetail, WorkOrderListItem, WorkOrderStatus } from '../api/types';
import { showError } from './errors';

/**
 * Open work orders with these statuses, one request per status (up to 100
 * each, far more than a shop has open at once). The board and the part order
 * form share these, so they are usually cached already.
 */
export function useWorkOrdersByStatus(statuses: WorkOrderStatus[]) {
  const results = useQueries({
    queries: statuses.map((status) => ({
      queryKey: ['work-orders', { status }],
      queryFn: () => api.get<Page<WorkOrderListItem>>(`/work-orders${query({ status, limit: 100 })}`),
    })),
  });
  const pages = Object.fromEntries(statuses.map((status, i) => [status, results[i].data])) as Partial<Record<WorkOrderStatus, Page<WorkOrderListItem>>>;
  return {
    pages,
    isLoading: results.some((r) => r.isLoading),
    error: results.find((r) => r.error)?.error ?? null,
  };
}

/** One work order with its lines. The work order page and its printable offer share it. */
export function useWorkOrder(id: string) {
  return useQuery({
    queryKey: ['work-order', id],
    queryFn: () => api.get<WorkOrderDetail>(`/work-orders/${id}`),
  });
}

/**
 * After a change to a work order: `refresh` reloads it and the board, and
 * `onError` shows the error; a 409 VERSION_CONFLICT means someone else changed
 * the order, so it reloads too.
 */
export function useWorkOrderSync(id: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['work-order', id] });
    queryClient.invalidateQueries({ queryKey: ['work-orders'] });
  };
  const onError = (error: unknown) => {
    showError(error);
    if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') refresh();
  };
  return { refresh, onError };
}
