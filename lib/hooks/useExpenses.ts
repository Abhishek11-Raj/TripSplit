'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  createExpense,
  deleteExpense,
  fetchExpenses,
  restoreExpense,
  updateExpense,
  type ExpenseDraft,
  type ExpenseRow,
} from '@/lib/api/expenses';
import { friendlyError } from '@/lib/api/errors';
import { qk } from '@/lib/api/keys';

function draftToRow(d: ExpenseDraft): ExpenseRow {
  return {
    id: d.id,
    trip_id: d.tripId,
    title: d.title,
    amount_minor: d.amountMinor,
    category: d.category,
    expense_date: d.date,
    paid_by: d.paidBy,
    split_type: d.splitType,
    is_fixed: d.isFixed,
    notes: d.notes ?? null,
    created_by: null,
    created_at: new Date().toISOString(),
    deleted_at: null,
    version: d.expectedVersion ?? 1,
    splits: Object.entries(d.shares)
      .filter(([, v]) => v > 0)
      .map(([member_id, amount_minor]) => ({
        member_id,
        amount_minor,
        override: d.overrides.includes(member_id),
      })),
  };
}

export function useExpenses(tripId: string, refetchInterval: number | false | (() => number | false) = false) {
  return useQuery({
    queryKey: qk.expenses(tripId),
    queryFn: () => fetchExpenses(tripId),
    refetchInterval,
  });
}

export function useCreateExpense(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createExpense,
    onMutate: async (d: ExpenseDraft) => {
      await qc.cancelQueries({ queryKey: qk.expenses(tripId) });
      const prev = qc.getQueryData<ExpenseRow[]>(qk.expenses(tripId));
      qc.setQueryData<ExpenseRow[]>(qk.expenses(tripId), (old) => [draftToRow(d), ...(old ?? [])]);
      return { prev };
    },
    onError: (e, d, ctx) => {
      qc.setQueryData(qk.expenses(tripId), ctx?.prev);
      toast.error(friendlyError(e), {
        action: {
          label: 'Retry',
          onClick: () =>
            createExpense(d)
              .then(() => qc.invalidateQueries({ queryKey: qk.expenses(tripId) }))
              .catch((err) => toast.error(friendlyError(err))),
        },
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.expenses(tripId) }),
  });
}

export function useUpdateExpense(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateExpense,
    onSettled: () => qc.invalidateQueries({ queryKey: qk.expenses(tripId) }),
  });
}

export function useDeleteExpense(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version?: number }) => deleteExpense(id, version),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ queryKey: qk.expenses(tripId) });
      const prev = qc.getQueryData<ExpenseRow[]>(qk.expenses(tripId));
      qc.setQueryData<ExpenseRow[]>(qk.expenses(tripId), (old) => (old ?? []).filter((e) => e.id !== id));
      return { prev };
    },
    onError: (e, _vars, ctx) => {
      qc.setQueryData(qk.expenses(tripId), ctx?.prev);
      toast.error(friendlyError(e));
    },
    onSuccess: (_data, { id }) => {
      toast('Expense deleted', {
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: () => {
            restoreExpense(id)
              .then(() => qc.invalidateQueries({ queryKey: qk.expenses(tripId) }))
              .catch((err) => toast.error(friendlyError(err)));
          },
        },
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.expenses(tripId) }),
  });
}
