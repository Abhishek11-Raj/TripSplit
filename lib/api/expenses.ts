import { supabase } from '@/lib/supabase/client';
import type { Category, ExpenseLite } from '@/lib/finance';

export interface ExpenseRow {
  id: string;
  trip_id: string;
  title: string;
  amount_minor: number;
  category: Category;
  expense_date: string;
  paid_by: string;
  split_type: 'equal' | 'exact';
  is_fixed: boolean;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  deleted_at: string | null;
  version: number;
  splits: { member_id: string; amount_minor: number; override: boolean }[];
}

export async function fetchExpenses(tripId: string): Promise<ExpenseRow[]> {
  const { data, error } = await supabase
    .from('expenses')
    .select('*, splits:expense_splits(member_id, amount_minor, override)')
    .eq('trip_id', tripId)
    .is('deleted_at', null)
    .order('expense_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ExpenseRow[];
}

export const toLite = (r: ExpenseRow): ExpenseLite => ({
  id: r.id,
  paidBy: r.paid_by,
  amountMinor: r.amount_minor,
  category: r.category,
  date: r.expense_date,
  splits: r.splits.map((s) => ({
    memberId: s.member_id,
    amountMinor: s.amount_minor,
    override: s.override,
  })),
});

export interface ExpenseDraft {
  id: string;
  tripId: string;
  title: string;
  amountMinor: number;
  category: Category;
  date: string;
  paidBy: string;
  splitType: 'equal' | 'exact';
  isFixed: boolean;
  notes?: string;
  shares: Record<string, number>;
  overrides: string[];
  expectedVersion?: number;
}

const splitsJson = (d: ExpenseDraft) =>
  Object.entries(d.shares)
    .filter(([, v]) => v > 0)
    .map(([member_id, amount_minor]) => ({
      member_id,
      amount_minor,
      override: d.overrides.includes(member_id),
    }));

export async function createExpense(d: ExpenseDraft) {
  const { error } = await supabase.rpc('create_expense', {
    p_id: d.id,
    p_trip: d.tripId,
    p_title: d.title,
    p_amount_minor: d.amountMinor,
    p_category: d.category,
    p_date: d.date,
    p_paid_by: d.paidBy,
    p_split_type: d.splitType,
    p_is_fixed: d.isFixed,
    // Generated Supabase types declare p_notes as string, but the SQL function
    // accepts NULL. Keep null at runtime when notes are absent.
    p_notes: (d.notes ?? null) as string,
    p_splits: splitsJson(d),
  });
  if (error) throw error;
}

export async function updateExpense(d: ExpenseDraft) {
  const { error } = await supabase.rpc('update_expense', {
    p_id: d.id,
    p_expected_version: d.expectedVersion!,
    p_title: d.title,
    p_amount_minor: d.amountMinor,
    p_category: d.category,
    p_date: d.date,
    p_paid_by: d.paidBy,
    p_split_type: d.splitType,
    p_is_fixed: d.isFixed,
    // Generated Supabase types declare p_notes as string, but the SQL function
    // accepts NULL. Keep null at runtime when notes are absent.
    p_notes: (d.notes ?? null) as string,
    p_splits: splitsJson(d),
  });
  if (error) throw error;
}

export const deleteExpense = async (id: string, version?: number) => {
  const { error } = await supabase.rpc('delete_expense', {
    p_id: id,
    p_expected_version: version,
  });
  if (error) throw error;
};

export const restoreExpense = async (id: string) => {
  const { error } = await supabase.rpc('restore_expense', { p_id: id });
  if (error) throw error;
};
