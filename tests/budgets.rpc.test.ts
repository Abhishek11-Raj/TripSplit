import { describe, it, expect, beforeAll } from 'vitest';
import { anon, hasSupabaseEnv, rawClient } from './helpers/supabase';

const suite = hasSupabaseEnv ? describe : describe.skip;

// Test trips are isolated by this prefix. There is no delete_trip RPC, so the
// audit runner removes these rows with the admin CLI after the suite finishes.
const AUDIT_PREFIX = 'E5 security audit';

suite('budget RPC and RLS rules', () => {
  let admin: Awaited<ReturnType<typeof anon>>;
  let member: typeof admin;
  let stranger: typeof admin;
  let tripId = '';

  beforeAll(async () => {
    admin = await anon();
    member = await anon();
    stranger = await anon();

    const t = await admin.rpc('create_trip', {
      p_name: `${AUDIT_PREFIX} open`,
      p_origin: 'A',
      p_destination: 'B',
      p_start: '2026-12-01',
      p_end: '2026-12-06',
      p_display_name: 'Alice',
    });
    expect(t.error).toBeNull();
    tripId = t.data as string;

    const code = (await admin.from('trips').select('join_code').eq('id', tripId).single()).data!.join_code;
    const joined = await member.rpc('join_trip', { p_code: code, p_display_name: 'Bob' });
    expect(joined.error).toBeNull();
  });

  it('lets an admin set and then update a category budget', async () => {
    const first = await admin.rpc('set_budget', { p_trip: tripId, p_category: 'food', p_amount: 600000 });
    expect(first.error).toBeNull();

    let row = await admin.from('budgets').select('amount_minor').eq('trip_id', tripId).eq('category', 'food').single();
    expect(row.data!.amount_minor).toBe(600000);

    const second = await admin.rpc('set_budget', { p_trip: tripId, p_category: 'food', p_amount: 650000 });
    expect(second.error).toBeNull();
    row = await admin.from('budgets').select('amount_minor').eq('trip_id', tripId).eq('category', 'food').single();
    expect(row.data!.amount_minor).toBe(650000);
  });

  it('lets a regular member read the budget but not change it', async () => {
    const read = await member.from('budgets').select('category, amount_minor').eq('trip_id', tripId);
    expect(read.error).toBeNull();
    expect(read.data).toContainEqual({ category: 'food', amount_minor: 650000 });

    const write = await member.rpc('set_budget', { p_trip: tripId, p_category: 'food', p_amount: 1 });
    expect(write.error?.message).toContain('FORBIDDEN');

    const row = await admin.from('budgets').select('amount_minor').eq('trip_id', tripId).eq('category', 'food').single();
    expect(row.data!.amount_minor).toBe(650000);
  });

  it('hides the budget from a stranger', async () => {
    const r = await stranger.from('budgets').select('*').eq('trip_id', tripId);
    expect(r.error).toBeNull();
    expect(r.data).toEqual([]);
  });

  it('does not let a stranger modify the budget', async () => {
    const write = await stranger.rpc('set_budget', { p_trip: tripId, p_category: 'food', p_amount: 1 });
    expect(write.error?.message).toContain('FORBIDDEN');

    const row = await admin.from('budgets').select('amount_minor').eq('trip_id', tripId).eq('category', 'food').single();
    expect(row.data!.amount_minor).toBe(650000);
  });

  it('has no anonymous table read or write access', async () => {
    const anonClient = rawClient();
    const read = await anonClient.from('budgets').select('*').eq('trip_id', tripId);
    expect(read.error).not.toBeNull();

    const write = await anonClient.from('budgets').insert({ trip_id: tripId, category: 'stay', amount_minor: 1 });
    expect(write.error).not.toBeNull();
  });

  it('rejects direct inserts, updates, and deletes even from an admin', async () => {
    const insert = await admin.from('budgets').insert({ trip_id: tripId, category: 'stay', amount_minor: 1 });
    expect(insert.error).not.toBeNull();

    const update = await admin.from('budgets').update({ amount_minor: 2 }).eq('trip_id', tripId);
    expect(update.error).not.toBeNull();

    const remove = await admin.from('budgets').delete().eq('trip_id', tripId);
    expect(remove.error).not.toBeNull();
  });

  it('rejects a negative budget', async () => {
    const r = await admin.rpc('set_budget', { p_trip: tripId, p_category: 'stay', p_amount: -1 });
    expect(r.error?.message).toContain('INVALID_BUDGET');
  });

  it('cannot modify budgets on a closed trip', async () => {
    const created = await admin.rpc('create_trip', {
      p_name: `${AUDIT_PREFIX} closed`,
      p_origin: 'A',
      p_destination: 'B',
      p_start: '2026-12-01',
      p_end: '2026-12-02',
      p_display_name: 'Alice',
    });
    const closedTripId = created.data as string;
    expect((await admin.rpc('set_budget', { p_trip: closedTripId, p_category: 'food', p_amount: 1000 })).error).toBeNull();
    expect((await admin.rpc('close_trip', { p_trip: closedTripId })).error).toBeNull();

    const blocked = await admin.rpc('set_budget', {
      p_trip: closedTripId,
      p_category: 'food',
      p_amount: 2000,
    });
    expect(blocked.error?.message).toContain('TRIP_CLOSED');

    const stillReadable = await admin
      .from('budgets')
      .select('amount_minor')
      .eq('trip_id', closedTripId)
      .eq('category', 'food')
      .single();
    expect(stillReadable.data!.amount_minor).toBe(1000);
  });
});
