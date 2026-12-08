import { describe, it, expect, beforeAll } from 'vitest';
import { anon } from './rls.test';
import { splitEqual } from '@/lib/finance';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const suite = url && key ? describe : describe.skip;

// Keep the fixture in the future relative to the run so a member joining now
// is eligible for the seeded expense dates.
const isoDay = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

suite('concurrent edits', () => {
  let a: Awaited<ReturnType<typeof anon>>;
  let b: typeof a;
  let tripId = '';
  let aliceId = '';
  let bobId = '';

  beforeAll(async () => {
    a = await anon();
    b = await anon();
    tripId = (
      await a.rpc('create_trip', {
        p_name: 'Conc test',
        p_origin: 'A',
        p_destination: 'B',
        p_start: isoDay(1),
        p_end: isoDay(6),
        p_display_name: 'Alice',
      })
    ).data as string;
    const code = (await a.from('trips').select('join_code').eq('id', tripId).single()).data!.join_code;
    await b.rpc('join_trip', { p_code: code, p_display_name: 'Bob' });
    const m = (await a.from('members').select('id, display_name').eq('trip_id', tripId)).data!;
    aliceId = m.find((x) => x.display_name === 'Alice')!.id;
    bobId = m.find((x) => x.display_name === 'Bob')!.id;
  });

  const mk = (payer: string, i: number) => {
    const id = crypto.randomUUID();
    const amt = 1000 + i;
    const shares = splitEqual(amt, [aliceId, bobId], id);
    return {
      p_id: id,
      p_trip: tripId,
      p_title: 'E' + i,
      p_amount_minor: amt,
      p_category: 'other',
      p_date: isoDay(2),
      p_paid_by: payer,
      p_split_type: 'equal',
      p_is_fixed: false,
      p_notes: null,
      p_splits: [
        { member_id: aliceId, amount_minor: shares[aliceId] },
        { member_id: bobId, amount_minor: shares[bobId] },
      ],
    };
  };

  it('20 simultaneous saves from two users all persist and balances still net to zero', async () => {
    const calls = Array.from({ length: 20 }, (_, i) =>
      (i % 2 ? b : a).rpc('create_expense', mk(i % 2 ? bobId : aliceId, i) as never)
    );
    const res = await Promise.all(calls);
    expect(res.filter((r) => r.error)).toHaveLength(0);
    const rows = await a.from('expenses').select('id').eq('trip_id', tripId);
    expect(rows.data).toHaveLength(20);
    const bal = await a.from('trip_balances').select('paid, consumed').eq('trip_id', tripId);
    expect(bal.data!.reduce((s, r) => s + ((r.paid ?? 0) - (r.consumed ?? 0)), 0)).toBe(0);
  });

  it('two edits with the same version: exactly one wins, the other gets VERSION_CONFLICT', async () => {
    const p = mk(aliceId, 99);
    await a.rpc('create_expense', p as never);
    const edit = (title: string) =>
      a.rpc('update_expense', {
        p_id: p.p_id,
        p_expected_version: 1,
        p_title: title,
        p_amount_minor: p.p_amount_minor,
        p_category: p.p_category,
        p_date: p.p_date,
        p_paid_by: p.p_paid_by,
        p_split_type: p.p_split_type,
        p_is_fixed: p.p_is_fixed,
        p_notes: p.p_notes,
        p_splits: p.p_splits,
      } as never);
    const [r1, r2] = await Promise.all([edit('First'), edit('Second')]);
    const errors = [r1, r2].filter((r) => r.error);
    expect(errors).toHaveLength(1);
    expect(errors[0].error!.message).toContain('VERSION_CONFLICT');
  });

  it('simultaneous stop inserts into the same slot both persist', async () => {
    const ins = (u: typeof a) =>
      u.from('stops').insert({ trip_id: tripId, position: 'a0V', name: 'Same slot ' + Math.random() });
    const [x, y] = await Promise.all([ins(a), ins(b)]);
    expect(x.error).toBeNull();
    expect(y.error).toBeNull();
  });
});
