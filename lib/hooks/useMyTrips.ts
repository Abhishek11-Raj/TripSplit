'use client';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { qk } from '@/lib/api/keys';
import type { TripRow } from './useTrip';

export interface TripSummaryCard extends TripRow {
  members: { id: string; display_name: string }[];
}

export function useMyTrips() {
  return useQuery({
    queryKey: qk.myTrips,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('trips')
        .select('*, members(id, display_name)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as TripSummaryCard[];
    },
  });
}
