'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { qk } from '@/lib/api/keys';
import type { Database } from '@/lib/supabase/types';

export type MemberRow = Database['public']['Tables']['members']['Row'];

export function useMembers(tripId: string, refetchInterval: number | false | (() => number | false) = false) {
  return useQuery({
    queryKey: qk.members(tripId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('members')
        .select('*')
        .eq('trip_id', tripId)
        .order('joined_at');
      if (error) throw error;
      return (data ?? []) as MemberRow[];
    },
    refetchInterval,
  });
}

export function useSessionUserId(): string | null {
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUserId(data.session?.user.id ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  return userId;
}

export function useMe(tripId: string): MemberRow | undefined {
  const userId = useSessionUserId();
  const { data: members } = useMembers(tripId);
  if (!userId || !members) return undefined;
  return members.find((m) => m.user_id === userId);
}
