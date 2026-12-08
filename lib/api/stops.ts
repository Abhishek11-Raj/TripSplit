import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/types';
import type { TravelMode } from '@/lib/supabase/app-types';
import type { StopLite } from '@/lib/route';

export type StopRow = Database['public']['Tables']['stops']['Row'];

export function fromStopRow(r: StopRow): StopLite {
  return {
    id: r.id,
    position: r.position,
    name: r.name,
    modeToNext: r.mode_to_next,
    arriveAt: r.arrive_at,
    departAt: r.depart_at,
    stayMinutes: r.stay_minutes,
    notes: r.notes,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

export async function fetchStops(tripId: string): Promise<StopRow[]> {
  const { data, error } = await supabase
    .from('stops')
    .select('*')
    .eq('trip_id', tripId)
    .is('deleted_at', null);
  if (error) throw error;
  return (data ?? []) as StopRow[];
}

export async function insertStop(s: {
  id: string;
  tripId: string;
  position: string;
  name: string;
  modeToNext: TravelMode | null;
  arriveAt?: string | null;
  departAt?: string | null;
  stayMinutes?: number | null;
  notes?: string | null;
}) {
  const { error } = await supabase.from('stops').insert({
    id: s.id,
    trip_id: s.tripId,
    position: s.position,
    name: s.name.trim(),
    mode_to_next: s.modeToNext,
    arrive_at: s.arriveAt ?? null,
    depart_at: s.departAt ?? null,
    stay_minutes: s.stayMinutes ?? null,
    notes: s.notes ?? null,
  });
  if (error && error.code !== '23505') throw error;
}

/** Column-level patch with no version check. For quick actions. */
export async function patchStop(id: string, patch: Database['public']['Tables']['stops']['Update']) {
  const { data, error } = await supabase
    .from('stops')
    .update(patch)
    .eq('id', id)
    .is('deleted_at', null)
    .select()
    .single();
  if (error) throw error;
  return data as StopRow;
}

/** Multi-field edit with optimistic concurrency. */
export async function saveStopEdit(
  id: string,
  expectedVersion: number,
  patch: Database['public']['Tables']['stops']['Update']
) {
  const { data, error } = await supabase
    .from('stops')
    .update(patch)
    .eq('id', id)
    .eq('version', expectedVersion)
    .select();
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('VERSION_CONFLICT');
  return data[0] as StopRow;
}

export async function rebaseEdit(id: string, mine: Database['public']['Tables']['stops']['Update']) {
  const { data: latest, error } = await supabase.from('stops').select('version').eq('id', id).single();
  if (error) throw error;
  return saveStopEdit(id, latest.version, mine);
}

export const deleteStop = (id: string) => patchStop(id, { deleted_at: new Date().toISOString() });

export const restoreStop = async (id: string) => {
  const { error } = await supabase.from('stops').update({ deleted_at: null }).eq('id', id);
  if (error) throw error;
};

export const setMode = (stopId: string, mode: TravelMode) => patchStop(stopId, { mode_to_next: mode });

export async function rebalance(tripId: string, items: { id: string; pos: string }[]) {
  const { error } = await supabase.rpc('rebalance_stops', { p_trip: tripId, p_items: items });
  if (error) throw error;
}
