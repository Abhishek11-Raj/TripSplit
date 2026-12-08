import { supabase } from '@/lib/supabase/client';
import type { Category } from '@/lib/finance';

export interface BudgetRow {
  trip_id: string;
  category: Category;
  amount_minor: number;
}

export async function fetchBudgets(tripId: string): Promise<BudgetRow[]> {
  const { data, error } = await supabase
    .from('budgets')
    .select('trip_id, category, amount_minor')
    .eq('trip_id', tripId);
  if (error) throw error;
  return (data ?? []) as unknown as BudgetRow[];
}

export async function setBudget(tripId: string, category: Category, amountMinor: number): Promise<void> {
  const { error } = await supabase.rpc('set_budget', {
    p_trip: tripId,
    p_category: category,
    p_amount: amountMinor,
  });
  if (error) throw error;
}
