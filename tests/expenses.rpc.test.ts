import { describe, it, expect, beforeAll } from 'vitest';
import { anon } from './rls.test';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const suite = url && key ? describe : describe.skip;

suite('expense RPC rules', () => {
  let a: Awaited<ReturnType<typeof anon>>;
  let tripId = '';
  let aliceId = '';
  let nehaId = '';

  const base = (over: Record<string, unknown> = {}) => ({
    p_id: crypto.randomUUID(),
    p_trip: tripId,
    p_title: 'Dinner',
    p_amount_minor: 240000,
    p_category: 'food',
    p_date: '2026-12-02',
    p_paid_by: aliceId,
    p_split_type: 'equal',
    p_is_fixed: false,
    p_notes: null,
    p_splits: [{ member_id: aliceId, amount_minor: 240000, override: false }],
    ...over,
  });

  beforeAll(async () => {
    a = await anon();
    const t = await a.rpc('create_trip', {
      p_name: 'Exp test',
      p_origin: 'A',
      p_destination: 'B',
      p_start: '2026-12-01',
      p_end: '2026-12-06',
      p_display_name: 'Alice',
    });
    tripId = t.data as string;
    const g = await a.rpc('add_guest', {
      p_trip: tripId,
      p_name: 'Neha',
      p_joined_at: '2026-12-04T08:00:00+05:30',
    });
    nehaId = g.data as string;
    const m = await a.from('members').select('id, role').eq('trip_id', tripId);
    aliceId = m.data!.find((x) => x.role === 'admin')!.id;
  });

  it('rejects splits that do not sum to the total', async () => {
    const r = await a.rpc('create_expense', base({ p_splits: [{ member_id: aliceId, amount_minor: 100 }] }) as never);
    expect(r.error?.message).toContain('SPLIT_SUM_MISMATCH');
  });

  it('rejects an uneven equal split', async () => {
    const r = await a.rpc(
      'create_expense',
      base({
        p_splits: [
          { member_id: aliceId, amount_minor: 120002 },
          { member_id: nehaId, amount_minor: 119998, override: true },
        ],
      }) as never
    );
    expect(r.error?.message).toContain('UNEVEN_EQUAL_SPLIT');
  });

  it('blocks a late joiner without override, allows it with admin override', async () => {
    const split = (override: boolean) => [
      { member_id: aliceId, amount_minor: 120000 },
      { member_id: nehaId, amount_minor: 120000, override },
    ];
    expect((await a.rpc('create_expense', base({ p_splits: split(false) }) as never)).error?.message).toContain(
      'NOT_ELIGIBLE'
    );
    const id = crypto.randomUUID();
    expect((await a.rpc('create_expense', base({ p_id: id, p_splits: split(true) }) as never)).error).toBeNull();
    const s = await a.from('expense_splits').select('override').eq('expense_id', id).eq('member_id', nehaId).single();
    expect(s.data!.override).toBe(true);
  });

  it('is idempotent when the same id is sent twice', async () => {
    const p = base();
    expect((await a.rpc('create_expense', p as never)).error).toBeNull();
    expect((await a.rpc('create_expense', p as never)).error).toBeNull();
    const rows = await a.from('expenses').select('id').eq('id', p.p_id);
    expect(rows.data).toHaveLength(1);
  });
});
