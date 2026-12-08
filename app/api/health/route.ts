import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.json({ ok: false, error: 'missing_env', at: new Date().toISOString() }, { status: 503 });
  }
  const sb = createClient(url, key);
  const { error } = await sb.from('trips').select('id').limit(1);
  return NextResponse.json({ ok: !error, at: new Date().toISOString() }, { status: error ? 503 : 200 });
}
