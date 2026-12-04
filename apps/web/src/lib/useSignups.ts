import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { PendingSignup } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { showError } from './errors';

const KEY = ['admin', 'signups'];

/** Shops waiting for the operator's approval. Asked for only when the operator is logged in. */
export function usePendingSignups() {
  const isAdmin = useAuthStore((s) => s.user?.isAdmin === true);
  return useQuery({ queryKey: KEY, queryFn: () => api.get<PendingSignup[]>('/admin/signups'), enabled: isAdmin });
}

/** Approves or rejects one sign-up, then refreshes the list (and the menu's counter). */
export function useDecideSignup(onDone: (decision: 'approve' | 'reject', signup: PendingSignup) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ decision, signup }: { decision: 'approve' | 'reject'; signup: PendingSignup }) => {
      if (decision === 'approve') await api.post(`/admin/signups/${signup.shopId}/approve`);
      else await api.delete(`/admin/signups/${signup.shopId}`);
    },
    onSuccess: (_, { decision, signup }) => onDone(decision, signup),
    onError: showError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
