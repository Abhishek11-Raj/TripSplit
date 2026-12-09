import { describe, it, expect, beforeAll } from 'vitest';
import { anon, hasSupabaseEnv, rawClient } from './helpers/supabase';

const suite = hasSupabaseEnv ? describe : describe.skip;

// Mirrors the budgets suite pattern: isolated trips prefixed for audit cleanup.
const AUDIT_PREFIX = 'E1 security audit';

suite('payment RPC and RLS rules', () => {
  let alice: Awaited<ReturnType<typeof anon>>; // trip admin (Alice)
  let bob: typeof alice; // regular member (Bob)
  let carol: typeof alice; // unrelated regular member (Carol)
  let stranger: typeof alice; // not a member of trip 1
  let tripId = '';
  let aliceId = '';
  let bobId = '';
  let carolId = '';
  let daveId = ''; // member of a different trip

  async function memberId(client: typeof alice, trip: string, name: string) {
    const { data, error } = await client.from('members').select('id, display_name').eq('trip_id', trip);
    expect(error).toBeNull();
    const row = (data ?? []).find((m) => m.display_name === name);
    expect(row, `member ${name}`).toBeTruthy();
    return row!.id as string;
  }

  function record(
    client: typeof alice,
    over: {
      p_id?: string;
      p_trip?: string;
      p_from?: string;
      p_to?: string;
      p_amount?: number;
      p_note?: string | null;
    } = {}
  ) {
    return client.rpc('record_payment', {
      p_id: over.p_id ?? crypto.randomUUID(),
      p_trip: over.p_trip ?? tripId,
      p_from: over.p_from ?? bobId,
      p_to: over.p_to ?? aliceId,
      p_amount: over.p_amount ?? 100000,
      p_note: over.p_note ?? 'E1 test',
    } as never);
  }

  async function activePayments(client: typeof alice) {
    const r = await client
      .from('payments')
      .select('*')
      .eq('trip_id', tripId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    expect(r.error).toBeNull();
    return r.data ?? [];
  }

  beforeAll(async () => {
    alice = await anon();
    bob = await anon();
    carol = await anon();
    stranger = await anon();

    const t = await alice.rpc('create_trip', {
      p_name: `${AUDIT_PREFIX} open`,
      p_origin: 'A',
      p_destination: 'B',
      p_start: '2026-12-01',
      p_end: '2026-12-06',
      p_display_name: 'Alice',
    });
    expect(t.error).toBeNull();
    tripId = t.data as string;

    const code = (await alice.from('trips').select('join_code').eq('id', tripId).single()).data!.join_code;
    expect((await bob.rpc('join_trip', { p_code: code, p_display_name: 'Bob' })).error).toBeNull();
    expect((await carol.rpc('join_trip', { p_code: code, p_display_name: 'Carol' })).error).toBeNull();

    // A second trip (created by the stranger) for cross-trip member checks.
    const t2 = await stranger.rpc('create_trip', {
      p_name: `${AUDIT_PREFIX} other`,
      p_origin: 'A',
      p_destination: 'B',
      p_start: '2026-12-01',
      p_end: '2026-12-02',
      p_display_name: 'Dave',
    });
    expect(t2.error).toBeNull();
    const trip2Id = t2.data as string;

    aliceId = await memberId(alice, tripId, 'Alice');
    bobId = await memberId(alice, tripId, 'Bob');
    carolId = await memberId(alice, tripId, 'Carol');
    daveId = await memberId(stranger, trip2Id, 'Dave');
  });

  it('1. authorized sender can record a payment', async () => {
    const id = crypto.randomUUID();
    const r = await record(bob, { p_id: id, p_amount: 100000, p_note: 'sender' });
    expect(r.error).toBeNull();
    expect(r.data).toBe(id);

    const row = (await alice.from('payments').select('*').eq('id', id).single()).data!;
    expect(row.from_member).toBe(bobId);
    expect(row.to_member).toBe(aliceId);
    expect(row.amount_minor).toBe(100000);
    expect(row.deleted_at).toBeNull();
  });

  it('2. authorized receiver can record a payment', async () => {
    const r = await record(alice, { p_amount: 110000, p_note: 'receiver' });
    expect(r.error).toBeNull();
  });

  it('3. admin can record a payment between other members', async () => {
    const r = await record(alice, { p_from: carolId, p_to: bobId, p_amount: 120000 });
    expect(r.error).toBeNull();
  });

  it('4. unrelated member cannot record a payment between others', async () => {
    const r = await record(carol, { p_amount: 1000 });
    expect(r.error?.message).toContain('FORBIDDEN');
  });

  it('5. stranger cannot read or record payments', async () => {
    const read = await stranger.from('payments').select('*').eq('trip_id', tripId);
    expect(read.error).toBeNull();
    expect(read.data).toEqual([]);

    const write = await record(stranger, { p_amount: 1000 });
    expect(write.error?.message).toContain('FORBIDDEN');
  });

  it('6. direct table writes are blocked even for an admin', async () => {
    const insert = await alice.from('payments').insert({
      id: crypto.randomUUID(),
      trip_id: tripId,
      from_member: bobId,
      to_member: aliceId,
      amount_minor: 100,
    });
    expect(insert.error).not.toBeNull();

    const update = await alice.from('payments').update({ amount_minor: 1 }).eq('trip_id', tripId);
    expect(update.error).not.toBeNull();

    const remove = await alice.from('payments').delete().eq('trip_id', tripId);
    expect(remove.error).not.toBeNull();
  });

  it('7. zero payment is rejected', async () => {
    const r = await record(bob, { p_amount: 0 });
    expect(r.error?.message).toContain('INVALID_PAYMENT');
  });

  it('8. negative payment is rejected', async () => {
    const r = await record(bob, { p_amount: -500 });
    expect(r.error?.message).toContain('INVALID_PAYMENT');
  });

  it('9. self-payment is rejected', async () => {
    const r = await record(bob, { p_from: bobId, p_to: bobId, p_amount: 1000 });
    expect(r.error?.message).toContain('INVALID_PAYMENT');
  });

  it('10. cross-trip member reference is rejected', async () => {
    const r = await record(bob, { p_to: daveId, p_amount: 1000 });
    expect(r.error?.message).toContain('INVALID_MEMBER');
  });

  it('11. duplicate UUID does not create a duplicate payment', async () => {
    const id = crypto.randomUUID();
    const first = await record(bob, { p_id: id, p_amount: 42000, p_note: 'dup' });
    const second = await record(bob, { p_id: id, p_amount: 42000, p_note: 'dup' });
    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    expect(second.data).toBe(id);

    const rows = (await alice.from('payments').select('id').eq('id', id)).data ?? [];
    expect(rows).toHaveLength(1);
  });

  it('12. payment creator can undo their payment (soft delete)', async () => {
    const id = crypto.randomUUID();
    expect((await record(bob, { p_id: id, p_amount: 50000 })).error).toBeNull();

    expect((await bob.rpc('delete_payment', { p_id: id })).error).toBeNull();

    const row = (await alice.from('payments').select('deleted_at').eq('id', id).single()).data!;
    expect(row.deleted_at).not.toBeNull();
    expect((await activePayments(alice)).map((p) => p.id)).not.toContain(id);
  });

  it("13. unrelated member cannot undo someone else's payment", async () => {
    const id = crypto.randomUUID();
    expect((await record(bob, { p_id: id, p_amount: 51000 })).error).toBeNull();

    const undo = await carol.rpc('delete_payment', { p_id: id });
    expect(undo.error?.message).toContain('FORBIDDEN');
    expect((await activePayments(alice)).map((p) => p.id)).toContain(id);
  });

  it('14. admin can undo a payment they did not create', async () => {
    const id = crypto.randomUUID();
    expect((await record(carol, { p_id: id, p_from: carolId, p_to: aliceId, p_amount: 52000 })).error).toBeNull();

    expect((await alice.rpc('delete_payment', { p_id: id })).error).toBeNull();
    const row = (await alice.from('payments').select('deleted_at').eq('id', id).single()).data!;
    expect(row.deleted_at).not.toBeNull();
  });

  it('20. partial payment is stored at the partial amount', async () => {
    const id = crypto.randomUUID();
    expect((await record(bob, { p_id: id, p_amount: 1000, p_note: 'part' })).error).toBeNull();
    const row = (await alice.from('payments').select('amount_minor').eq('id', id).single()).data!;
    expect(row.amount_minor).toBe(1000);
  });

  it('set_upi_id: owner can set, clear, and cannot set for someone else', async () => {
    expect(
      (await bob.rpc('set_upi_id', { p_member: bobId, p_upi: 'bob@okaxis' } as never)).error
    ).toBeNull();
    let row = (await alice.from('members').select('upi_id').eq('id', bobId).single()).data!;
    expect(row.upi_id).toBe('bob@okaxis');

    // Alice (admin) still may not change Bob's UPI ID.
    const other = await alice.rpc('set_upi_id', { p_member: bobId, p_upi: 'hijack@okaxis' } as never);
    expect(other.error?.message).toContain('FORBIDDEN');

    const invalid = await bob.rpc('set_upi_id', { p_member: bobId, p_upi: 'not-an-upi' } as never);
    expect(invalid.error?.message).toContain('INVALID_UPI');

    expect(
      (await bob.rpc('set_upi_id', { p_member: bobId, p_upi: '' } as never)).error
    ).toBeNull();
    row = (await alice.from('members').select('upi_id').eq('id', bobId).single()).data!;
    expect(row.upi_id).toBeNull();
  });

  it('9b. strangers have no anonymous access to payments', async () => {
    const anonClient = rawClient();
    const read = await anonClient.from('payments').select('*').eq('trip_id', tripId);
    expect(read.error).not.toBeNull();

    const write = await anonClient.from('payments').insert({
      id: crypto.randomUUID(),
      trip_id: tripId,
      from_member: bobId,
      to_member: aliceId,
      amount_minor: 100,
    });
    expect(write.error).not.toBeNull();
  });

  // The following cases need a closed trip and run last, in file order.
  it('15/16. recording and undoing payments still work after closure', async () => {
    expect((await alice.rpc('close_trip', { p_trip: tripId })).error).toBeNull();

    const id = crypto.randomUUID();
    const recorded = await record(bob, { p_id: id, p_amount: 777000, p_note: 'after close' });
    expect(recorded.error).toBeNull();
    expect((await activePayments(alice)).map((p) => p.id)).toContain(id);

    expect((await bob.rpc('delete_payment', { p_id: id })).error).toBeNull();
    expect((await activePayments(alice)).map((p) => p.id)).not.toContain(id);
  });

  it('17. expense creation remains blocked after closure', async () => {
    const r = await alice.rpc('create_expense', {
      p_id: crypto.randomUUID(),
      p_trip: tripId,
      p_title: 'Late dinner',
      p_amount_minor: 240000,
      p_category: 'food',
      p_date: '2026-12-02',
      p_paid_by: aliceId,
      p_split_type: 'equal',
      p_is_fixed: false,
      p_notes: null,
      p_splits: [{ member_id: aliceId, amount_minor: 240000, override: false }],
    } as never);
    expect(r.error?.message).toContain('TRIP_CLOSED');
  });

  it('18. stop modifications remain blocked after closure', async () => {
    const r = await alice.from('stops').insert({ trip_id: tripId, position: 'a9V', name: 'Too late' });
    expect(r.error).not.toBeNull();
  });

  it('19. undo restores the outstanding (active-payments) balance inputs', async () => {
    // Balance restoration itself is covered by the golden unit test
    // (tests/finance/payments.test.ts). Here we assert the DB-side contract
    // those balances are derived from: an undone payment leaves the active set.
    const id = crypto.randomUUID();
    expect((await record(bob, { p_id: id, p_amount: 33000 })).error).toBeNull();
    expect((await activePayments(alice)).map((p) => p.id)).toContain(id);

    expect((await bob.rpc('delete_payment', { p_id: id })).error).toBeNull();
    expect((await activePayments(alice)).map((p) => p.id)).not.toContain(id);
  });
});
