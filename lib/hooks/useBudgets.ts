'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchBudgets, setBudget } from '@/lib/api/budgets';
import { qk } from '@/lib/api/keys';
import type { Category } from '@/lib/finance';

export function useBudgets(tripId: string, refetchInterval: number | false | (() => number | false) = false) {
  return useQuery({
    queryKey: qk.budgets(tripId),
    queryFn: () => fetchBudgets(tripId),
    refetchInterval,
  });
}

export function useSetBudget(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ category, amountMinor }: { category: Category; amountMinor: number }) =>
      setBudget(tripId, category, amountMinor),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.budgets(tripId) }),
  });
}
