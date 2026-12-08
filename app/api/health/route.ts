import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const at = new Date().toISOString();
  if (!url || !key) {
    console.error('[health] missing Supabase environment variables');
    return NextResponse.json({ ok: false, at }, { status: 503 });
  }
  const sb = createClient(url, key);
  const { data, error } = await sb.rpc('health_check');
  if (error) {
    console.error(`[health] health_check RPC failed: ${error.code ?? 'unknown'}`);
    return NextResponse.json({ ok: false, at }, { status: 503 });
  }
  const ok = data === true;
  return NextResponse.json({ ok, at }, { status: ok ? 200 : 503 });
}
