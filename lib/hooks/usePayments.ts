'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deletePayment, fetchPayments, recordPayment, setUpiId } from '@/lib/api/payments';
import { qk } from '@/lib/api/keys';

export function usePayments(tripId: string, refetchInterval: number | false | (() => number | false) = false) {
  return useQuery({
    queryKey: qk.payments(tripId),
    queryFn: () => fetchPayments(tripId),
    refetchInterval,
  });
}

export function useRecordPayment(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      from: string;
      to: string;
      amountMinor: number;
      note?: string | null;
    }) => recordPayment({ ...input, tripId }),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.payments(tripId) }),
  });
}

export function useDeletePayment(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deletePayment(id),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.payments(tripId) }),
  });
}

export function useSetUpiId(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, upi }: { memberId: string; upi: string | null }) => setUpiId(memberId, upi),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.members(tripId) }),
  });
}
