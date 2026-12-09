'use client';
import { useEffect, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { hasSupabaseEnv, supabase } from '@/lib/supabase/client';
import { qk } from '@/lib/api/keys';
import type { LiveStatus } from '@/components/shared/trip-context';

type Row = { id: string; version?: number; deleted_at?: string | null };

function patchList(qc: QueryClient, key: readonly unknown[], p: RealtimePostgresChangesPayload<Row>) {
  qc.setQueryData<Row[]>(key, (old) => {
    const list = old ?? [];
    if (p.eventType === 'DELETE') return list.filter((r) => r.id !== (p.old as Row).id);
    const row = p.new as Row;
    if (row.deleted_at) return list.filter((r) => r.id !== row.id);
    const i = list.findIndex((r) => r.id === row.id);
    if (i === -1) return [...list, row];
    const cur = list[i];
    if (cur.version !== undefined && row.version !== undefined && cur.version > row.version) return list;
    const next = [...list];
    next[i] = row;
    return next;
  });
}

export function useTripRealtime(tripId: string, myMemberId?: string) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [onlineIds, setOnlineIds] = useState<string[]>([]);

  useEffect(() => {
    if (!hasSupabaseEnv) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let paymentTimer: ReturnType<typeof setTimeout> | null = null;
    let wasDown = false;
    const refreshExpenses = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        qc.invalidateQueries({ queryKey: qk.expenses(tripId) });
      }, 300);
    };
    const refreshPayments = () => {
      if (paymentTimer) return;
      paymentTimer = setTimeout(() => {
        paymentTimer = null;
        qc.invalidateQueries({ queryKey: qk.payments(tripId) });
      }, 300);
    };

    const byTrip = 'trip_id=eq.' + tripId;
    const ch = supabase
      .channel('trip:' + tripId, { config: { presence: { key: myMemberId ?? 'guest' } } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stops', filter: byTrip }, (p) =>
        patchList(qc, qk.stops(tripId), p as never)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: byTrip }, (p) =>
        patchList(qc, qk.members(tripId), p as never)
      )
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips', filter: 'id=eq.' + tripId }, (p) =>
        qc.setQueryData(qk.trip(tripId), p.new)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses', filter: byTrip }, refreshExpenses)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expense_splits', filter: byTrip }, refreshExpenses)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: byTrip }, refreshPayments)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_log', filter: byTrip }, () =>
        qc.invalidateQueries({ queryKey: qk.activity(tripId) })
      )
      .on('presence', { event: 'sync' }, () => setOnlineIds(Object.keys(ch.presenceState())))
      .subscribe(async (s) => {
        if (s === 'SUBSCRIBED') {
          setStatus('live');
          await ch.track({ at: Date.now() });
          if (wasDown) {
            wasDown = false;
            qc.invalidateQueries({ predicate: (q) => String(q.queryKey[1]) === tripId });
          }
        } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
          wasDown = true;
          setStatus('offline');
        }
      });

    return () => {
      if (timer) clearTimeout(timer);
      if (paymentTimer) clearTimeout(paymentTimer);
      supabase.removeChannel(ch);
    };
  }, [tripId, myMemberId, qc]);

  return { status, onlineIds };
}
