import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';

export type TravelMode = 'car' | 'bus' | 'train' | 'flight' | 'bike' | 'walk';

export interface StopLite {
  id: string;
  position: string;
  name: string;
  modeToNext: TravelMode | null;
  arriveAt: string | null;
  departAt: string | null;
  stayMinutes: number | null;
  notes: string | null;
  version: number;
  deletedAt: string | null;
}

export class NeedsRebalance extends Error {
  constructor() {
    super('Stop keys collide, rebalance required');
  }
}

/** Live stops in route order. Plain string comparison equals the database COLLATE C ordering. Ties break by id. */
export function sortStops<T extends { id: string; position: string; deletedAt?: string | null }>(stops: T[]): T[] {
  return stops
    .filter((s) => !s.deletedAt)
    .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1));
}

export function keyBetween(a: string | null, b: string | null): string {
  if (a !== null && b !== null && a >= b) throw new NeedsRebalance();
  return generateKeyBetween(a, b);
}

/** New stop after `afterId`. It inherits that stop's mode, so both new legs keep the old mode. Touches no other row. */
export function planInsertAfter(sorted: StopLite[], afterId: string) {
  const i = sorted.findIndex((s) => s.id === afterId);
  if (i < 0) throw new Error('NOT_FOUND');
  const prev = sorted[i];
  const next = sorted[i + 1] ?? null;
  return {
    position: keyBetween(prev.position, next ? next.position : null),
    modeToNext: prev.modeToNext,
  };
}

/** `toIndex` is the dragged stop's index in the final list. Only that one row changes. */
export function planMove(sorted: StopLite[], id: string, toIndex: number): string {
  const rest = sorted.filter((s) => s.id !== id);
  const idx = Math.max(0, Math.min(toIndex, rest.length));
  return keyBetween(idx > 0 ? rest[idx - 1].position : null, idx < rest.length ? rest[idx].position : null);
}

export function rebalanceKeys(sorted: { id: string }[]): { id: string; pos: string }[] {
  const keys = generateNKeysBetween(null, null, sorted.length);
  return sorted.map((s, i) => ({ id: s.id, pos: keys[i] }));
}
