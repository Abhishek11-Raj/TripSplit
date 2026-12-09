import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/types';

/**
 * Build a Supabase client that acts as the calling user (their access token,
 * their RLS permissions — never the service role). The token is verified with
 * Supabase Auth (`auth.getUser`) and the verified user is returned for
 * rate limiting; unverified JWT claims are never trusted.
 */
export async function createAuthedSupabase(
  req: Request
): Promise<{ sb: SupabaseClient<Database>; userId: string } | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
  if (!token) return null;

  const sb = createClient<Database>(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return null;
  return { sb, userId: data.user.id };
}
