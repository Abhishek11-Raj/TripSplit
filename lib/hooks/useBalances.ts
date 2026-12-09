'use client';
import { useMemo } from 'react';
import { computeBalances, netOf, settle } from '@/lib/finance';
import { toLite } from '@/lib/api/expenses';
import { toPayment } from '@/lib/api/payments';
import { useMembers } from './useMembers';
import { useExpenses } from './useExpenses';
import { usePayments } from './usePayments';

export function useBalances(tripId: string) {
  const membersQ = useMembers(tripId);
  const expensesQ = useExpenses(tripId);
  const paymentsQ = usePayments(tripId);
  const members = membersQ.data;
  const expenses = expensesQ.data;
  const payments = paymentsQ.data;

  const data = useMemo(() => {
    if (!members || !expenses || !payments) return null;
    const lite = expenses.map(toLite);
    const financePayments = payments.map(toPayment);
    const balances = computeBalances(
      members.map((m) => m.id),
      lite,
      financePayments
    );
    return {
      balances,
      transfers: settle(netOf(balances)),
      total: lite.reduce((s, e) => s + e.amountMinor, 0),
      lite,
      payments,
    };
  }, [members, expenses, payments]);

  return {
    data,
    isLoading: membersQ.isLoading || expensesQ.isLoading || paymentsQ.isLoading,
    isError: membersQ.isError || expensesQ.isError || paymentsQ.isError,
    error: membersQ.error ?? expensesQ.error ?? paymentsQ.error,
    refetch: () => {
      membersQ.refetch();
      expensesQ.refetch();
      paymentsQ.refetch();
    },
  };
}
