import { describe, it, expect } from 'vitest';
import { anon } from './rls.test';
import { computeBalances, splitEqual } from '@/lib/finance';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const suite = url && key ? describe : describe.skip;

suite('trip_balances SQL view cross-check', () => {
  it('matches computeBalances for paid and consumed', async () => {
    const a = await anon();
    const tripId = (
      await a.rpc('create_trip', {
        p_name: 'CrossCheck',
        p_origin: 'A',
        p_destination: 'B',
        p_start: '2026-12-01',
        p_end: '2026-12-05',
        p_display_name: 'Aman',
      })
    ).data as string;

    const riyaId = (await a.rpc('add_guest', { p_trip: tripId, p_name: 'Riya' })).data as string;
    const membersRes = await a.from('members').select('id, display_name').eq('trip_id', tripId);
    const amanId = membersRes.data!.find((m) => m.display_name === 'Aman')!.id;

    const eId = crypto.randomUUID();
    const shares = splitEqual(100000, [amanId, riyaId], eId);
    await a.rpc('create_expense', {
      p_id: eId,
      p_trip: tripId,
      p_title: 'Hotel',
      p_amount_minor: 100000,
      p_category: 'stay',
      p_date: '2026-12-01',
      p_paid_by: amanId,
      p_split_type: 'equal',
      p_is_fixed: true,
      p_notes: null,
      p_splits: [
        { member_id: amanId, amount_minor: shares[amanId], override: false },
        { member_id: riyaId, amount_minor: shares[riyaId], override: false },
      ],
    });

    const sqlBal = await a.from('trip_balances').select('member_id, paid, consumed').eq('trip_id', tripId);
    expect(sqlBal.error).toBeNull();

    const tsBal = computeBalances([amanId, riyaId], [
      {
        id: eId,
        paidBy: amanId,
        amountMinor: 100000,
        category: 'stay',
        date: '2026-12-01',
        splits: [
          { memberId: amanId, amountMinor: shares[amanId] },
          { memberId: riyaId, amountMinor: shares[riyaId] },
        ],
      },
    ]);

    for (const row of sqlBal.data!) {
      expect(row.paid).toBe(tsBal[row.member_id!].paid);
      expect(row.consumed).toBe(tsBal[row.member_id!].consumed);
    }
  });
});
