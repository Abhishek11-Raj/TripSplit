'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  deleteStop,
  fetchStops,
  fromStopRow,
  insertStop,
  patchStop,
  rebalance,
  rebaseEdit,
  restoreStop,
  saveStopEdit,
  setMode,
  type StopRow,
} from '@/lib/api/stops';
import { friendlyError } from '@/lib/api/errors';
import { qk } from '@/lib/api/keys';
import {
  keyBetween,
  NeedsRebalance,
  planInsertAfter,
  planMove,
  rebalanceKeys,
  sortStops,
  type TravelMode,
} from '@/lib/route';

export function useStops(tripId: string, refetchInterval: number | false | (() => number | false) = false) {
  return useQuery({
    queryKey: qk.stops(tripId),
    queryFn: () => fetchStops(tripId),
    refetchInterval,
  });
}

export function useInsertStop(tripId: string) {
  const qc = useQueryClient();
  const read = () => sortStops((qc.getQueryData<StopRow[]>(qk.stops(tripId)) ?? []).map(fromStopRow));

  return useMutation({
    mutationFn: async (input: {
      id: string;
      afterId: string | null;
      name: string;
      arriveAt: string | null;
      departAt: string | null;
      stayMinutes: number | null;
      notes: string | null;
    }) => {
      const computePos = () => {
        const sorted = read();
        if (input.afterId) {
          const exists = sorted.some((s) => s.id === input.afterId);
          if (exists) return planInsertAfter(sorted, input.afterId);
          toast('The previous stop was deleted, so this stop was added at the end.');
        }
        const last = sorted[sorted.length - 1] ?? null;
        return { position: keyBetween(last ? last.position : null, null), modeToNext: null };
      };

      let planned: { position: string; modeToNext: TravelMode | null };
      try {
        planned = computePos();
      } catch (e) {
        if (!(e instanceof NeedsRebalance)) throw e;
        await rebalance(tripId, rebalanceKeys(read()));
        await qc.refetchQueries({ queryKey: qk.stops(tripId) });
        planned = computePos();
      }

      await insertStop({
        id: input.id,
        tripId,
        position: planned.position,
        name: input.name,
        modeToNext: planned.modeToNext,
        arriveAt: input.arriveAt,
        departAt: input.departAt,
        stayMinutes: input.stayMinutes,
        notes: input.notes,
      });
    },
    onError: (e) => toast.error(friendlyError(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.stops(tripId) }),
  });
}

export function useMoveStop(tripId: string) {
  const qc = useQueryClient();
  const read = () => sortStops((qc.getQueryData<StopRow[]>(qk.stops(tripId)) ?? []).map(fromStopRow));

  return useMutation({
    mutationFn: async ({ id, toIndex }: { id: string; toIndex: number }) => {
      try {
        return await patchStop(id, { position: planMove(read(), id, toIndex) });
      } catch (e) {
        if (!(e instanceof NeedsRebalance)) throw e;
        await rebalance(tripId, rebalanceKeys(read()));
        await qc.refetchQueries({ queryKey: qk.stops(tripId) });
        return patchStop(id, { position: planMove(read(), id, toIndex) });
      }
    },
    onMutate: async ({ id, toIndex }) => {
      await qc.cancelQueries({ queryKey: qk.stops(tripId) });
      const prev = qc.getQueryData<StopRow[]>(qk.stops(tripId));
      try {
        const position = planMove(read(), id, toIndex);
        qc.setQueryData<StopRow[]>(qk.stops(tripId), (old) =>
          (old ?? []).map((s) => (s.id === id ? { ...s, position } : s))
        );
      } catch {
        // collision: skip optimistic step, mutation will rebalance
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(qk.stops(tripId), ctx?.prev);
      toast.error(friendlyError(e));
    },
    onSuccess: () => {
      toast('Route updated. Check the travel modes for the changed legs.');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.stops(tripId) }),
  });
}

export function useSetMode(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ stopId, mode }: { stopId: string; mode: TravelMode }) => setMode(stopId, mode),
    onMutate: async ({ stopId, mode }) => {
      await qc.cancelQueries({ queryKey: qk.stops(tripId) });
      const prev = qc.getQueryData<StopRow[]>(qk.stops(tripId));
      qc.setQueryData<StopRow[]>(qk.stops(tripId), (old) =>
        (old ?? []).map((s) => (s.id === stopId ? { ...s, mode_to_next: mode } : s))
      );
      return { prev };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(qk.stops(tripId), ctx?.prev);
      toast.error(friendlyError(e));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.stops(tripId) }),
  });
}

export function useSetStopCoords(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, version, lat, lng }: { id: string; version: number; lat: number; lng: number }) => {
      try {
        return await saveStopEdit(id, version, { lat, lng });
      } catch (e) {
        if ((e as { message?: string })?.message === 'VERSION_CONFLICT') {
          return await rebaseEdit(id, { lat, lng });
        }
        throw e;
      }
    },
    onMutate: async ({ id, lat, lng }) => {
      await qc.cancelQueries({ queryKey: qk.stops(tripId) });
      const prev = qc.getQueryData<StopRow[]>(qk.stops(tripId));
      qc.setQueryData<StopRow[]>(qk.stops(tripId), (old) =>
        (old ?? []).map((s) => (s.id === id ? { ...s, lat, lng } : s))
      );
      return { prev };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(qk.stops(tripId), ctx?.prev);
      toast.error(friendlyError(e));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.stops(tripId) }),
  });
}

export function useDeleteStop(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteStop(id),
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: qk.stops(tripId) });
      const prev = qc.getQueryData<StopRow[]>(qk.stops(tripId));
      qc.setQueryData<StopRow[]>(qk.stops(tripId), (old) => (old ?? []).filter((s) => s.id !== id));
      return { prev };
    },
    onError: (e, _id, ctx) => {
      qc.setQueryData(qk.stops(tripId), ctx?.prev);
      toast.error(friendlyError(e));
    },
    onSuccess: (_d, id) => {
      toast('Stop removed', {
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: () => {
            restoreStop(id)
              .then(() => qc.invalidateQueries({ queryKey: qk.stops(tripId) }))
              .catch((err) => toast.error(friendlyError(err)));
          },
        },
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.stops(tripId) }),
  });
}
