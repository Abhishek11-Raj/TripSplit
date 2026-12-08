'use client';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { qk } from '@/lib/api/keys';
import type { Database } from '@/lib/supabase/types';

export type TripRow = Database['public']['Tables']['trips']['Row'];

export function useTrip(tripId: string, refetchInterval: number | false | (() => number | false) = false) {
  return useQuery({
    queryKey: qk.trip(tripId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('trips')
        .select('*')
        .eq('id', tripId)
        .maybeSingle();
      if (error) throw error;
      return data as TripRow | null;
    },
    refetchInterval,
  });
}
