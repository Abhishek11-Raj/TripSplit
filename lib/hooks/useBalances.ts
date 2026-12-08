'use client';
import { useMemo } from 'react';
import { computeBalances, netOf, settle } from '@/lib/finance';
import { toLite } from '@/lib/api/expenses';
import { useMembers } from './useMembers';
import { useExpenses } from './useExpenses';

export function useBalances(tripId: string) {
  const membersQ = useMembers(tripId);
  const expensesQ = useExpenses(tripId);
  const members = membersQ.data;
  const expenses = expensesQ.data;

  const data = useMemo(() => {
    if (!members || !expenses) return null;
    const lite = expenses.map(toLite);
    const balances = computeBalances(
      members.map((m) => m.id),
      lite
    );
    return {
      balances,
      transfers: settle(netOf(balances)),
      total: lite.reduce((s, e) => s + e.amountMinor, 0),
      lite,
    };
  }, [members, expenses]);

  return {
    data,
    isLoading: membersQ.isLoading || expensesQ.isLoading,
    isError: membersQ.isError || expensesQ.isError,
    error: membersQ.error ?? expensesQ.error,
    refetch: () => {
      membersQ.refetch();
      expensesQ.refetch();
    },
  };
}
