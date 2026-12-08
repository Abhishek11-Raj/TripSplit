'use client';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { qk } from '@/lib/api/keys';
import { formatMinor } from '@/lib/finance';
import type { Database } from '@/lib/supabase/types';

export type ActivityRow = Database['public']['Tables']['activity_log']['Row'];

export function useActivity(tripId: string, refetchInterval: number | false | (() => number | false) = false) {
  return useQuery({
    queryKey: qk.activity(tripId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('activity_log')
        .select('*')
        .eq('trip_id', tripId)
        .order('id', { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as ActivityRow[];
    },
    refetchInterval,
  });
}

export function describeActivity(
  row: ActivityRow,
  memberMap: Map<string, string>,
  currency: string
): string {
  const actor = row.actor ? memberMap.get(row.actor) ?? 'Someone' : 'Someone';
  const meta = (row.meta ?? {}) as Record<string, unknown>;
  const title = typeof meta.title === 'string' ? meta.title : '';
  const name = typeof meta.name === 'string' ? meta.name : '';
  const amt = typeof meta.amount_minor === 'number' ? formatMinor(meta.amount_minor, currency) : '';

  switch (row.action) {
    case 'trip.created':
      return `${actor} created the trip`;
    case 'trip.updated':
      return `${actor} updated trip settings`;
    case 'trip.closed':
      return `${actor} closed the trip`;
    case 'trip.reopened':
      return `${actor} reopened the trip`;
    case 'trip.code_rotated':
      return `${actor} generated a new invite code`;
    case 'member.joined':
      return `${name || actor} joined the trip`;
    case 'member.claimed':
      return `${actor} claimed their member profile`;
    case 'member.guest_added':
      return `${actor} added guest ${name}`;
    case 'member.left':
      return `${actor} marked a member as left`;
    case 'member.rejoined':
      return `${actor} rejoined a member`;
    case 'expense.created':
      return `${actor} added ${title} ${amt}`.trim();
    case 'expense.updated':
      return `${actor} updated ${title}`.trim();
    case 'expense.deleted':
      return `${actor} deleted ${title}`.trim();
    case 'expense.restored':
      return `${actor} restored ${title}`.trim();
    case 'budget.set': {
      const category = typeof meta.category === 'string' ? meta.category : 'category';
      const label = category.charAt(0).toUpperCase() + category.slice(1);
      return `${actor} set the ${label} budget${amt ? ' to ' + amt : ''}`;
    }
    default:
      return `${actor} performed ${row.action}`;
  }
}
