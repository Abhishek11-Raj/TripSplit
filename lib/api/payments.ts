import { supabase } from '@/lib/supabase/client';
import type { Payment as FinancePayment } from '@/lib/finance';

export interface PaymentRow {
  id: string;
  trip_id: string;
  from_member: string;
  to_member: string;
  amount_minor: number;
  paid_on: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
  deleted_at: string | null;
}

/** Active (not soft-deleted) payments for a trip, newest first. */
export async function fetchPayments(tripId: string): Promise<PaymentRow[]> {
  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .eq('trip_id', tripId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as PaymentRow[];
}

export function toPayment(row: PaymentRow): FinancePayment {
  return { from: row.from_member, to: row.to_member, amountMinor: row.amount_minor };
}

export async function recordPayment(input: {
  id: string;
  tripId: string;
  from: string;
  to: string;
  amountMinor: number;
  note?: string | null;
}): Promise<string> {
  const note = input.note?.trim() ? input.note.trim() : undefined;
  const { data, error } = await supabase.rpc('record_payment', {
    p_id: input.id,
    p_trip: input.tripId,
    p_from: input.from,
    p_to: input.to,
    p_amount: input.amountMinor,
    p_note: note,
  });
  if (error) throw error;
  return data as string;
}

export async function deletePayment(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_payment', { p_id: id });
  if (error) throw error;
}

/** Set (or clear, with null/empty) the signed-in user's own UPI ID. */
export async function setUpiId(memberId: string, upi: string | null): Promise<void> {
  const { error } = await supabase.rpc('set_upi_id', {
    p_member: memberId,
    p_upi: upi?.trim() ? upi.trim() : '',
  });
  if (error) throw error;
}
