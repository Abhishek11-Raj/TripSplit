import { createClient } from '@supabase/supabase-js';
import { describe, it, expect, beforeAll } from 'vitest';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const suite = url && key ? describe : describe.skip;

export async function anon() {
  const c = createClient(url!, key!, { auth: { persistSession: false } });
  const { error } = await c.auth.signInAnonymously();
  if (error) throw error;
  return c;
}

suite('RLS and member rules', () => {
  let a: Awaited<ReturnType<typeof anon>>;
  let b: typeof a;
  let tripId = '';
  let code = '';

  beforeAll(async () => {
    a = await anon();
    b = await anon();
    const created = await a.rpc('create_trip', {
      p_name: 'RLS test',
      p_origin: 'A',
      p_destination: 'B',
      p_start: '2026-12-10',
      p_end: '2026-12-12',
      p_display_name: 'Alice',
    });
    expect(created.error).toBeNull();
    tripId = created.data as string;
    const t = await a.from('trips').select('join_code').eq('id', tripId).single();
    code = t.data!.join_code;
  });

  it('hides the trip from a stranger', async () => {
    const r = await b.from('trips').select('*').eq('id', tripId);
    expect(r.data).toEqual([]);
  });

  it('blocks a stranger from writing stops', async () => {
    const r = await b.from('stops').insert({ trip_id: tripId, position: 'a0V', name: 'Hack' });
    expect(r.error).not.toBeNull();
  });

  it('blocks direct writes to members and expenses for everyone', async () => {
    const m = await a.from('members').update({ role: 'member' }).eq('trip_id', tripId);
    expect(m.error).not.toBeNull();
    const e = await a.from('expenses').insert({ trip_id: tripId, title: 'x', amount_minor: 100, paid_by: tripId });
    expect(e.error).not.toBeNull();
  });

  it('lets B join with the code, then read, but not manage', async () => {
    const j = await b.rpc('join_trip', { p_code: code, p_display_name: 'Bob' });
    expect(j.error).toBeNull();
    const r = await b.from('trips').select('id').eq('id', tripId);
    expect(r.data).toHaveLength(1);
    const members = await b.from('members').select('id, role').eq('trip_id', tripId);
    const alice = members.data!.find((m) => m.role === 'admin')!;
    const bad = await b.rpc('set_member_role', { p_member: alice.id, p_role: 'member' });
    expect(bad.error?.message).toContain('FORBIDDEN');
  });

  it('join is idempotent and the last admin cannot be demoted', async () => {
    const again = await b.rpc('join_trip', { p_code: code, p_display_name: 'Bob' });
    expect(again.error).toBeNull();
    const members = await a.from('members').select('id, role').eq('trip_id', tripId);
    expect(members.data).toHaveLength(2);
    const alice = members.data!.find((m) => m.role === 'admin')!;
    const r = await a.rpc('set_member_role', { p_member: alice.id, p_role: 'member' });
    expect(r.error?.message).toContain('LAST_ADMIN');
  });
});
