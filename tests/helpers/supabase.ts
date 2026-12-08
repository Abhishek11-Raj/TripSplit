import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const hasSupabaseEnv = Boolean(url && key);

export function rawClient() {
  if (!url || !key) throw new Error('Supabase test env is not configured');
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function anon() {
  const client = rawClient();
  const { error } = await client.auth.signInAnonymously();
  if (error) throw error;
  return client;
}
