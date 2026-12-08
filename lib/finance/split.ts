import { assertMinor } from './money';
import type { Minor } from './types';

/** 32-bit FNV-1a: tiny, deterministic, identical in browser and tests. */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Largest-remainder apportionment. Weights are positive integers (all 1 for an equal split).
 * The shares always sum to `total` exactly. Ties are broken by a rotation seeded from `seed`
 * (use the expense id), so the extra minor unit does not always land on the same person.
 */
export function splitByWeights(total: Minor, weights: Record<string, number>, seed = ''): Record<string, Minor> {
  assertMinor(total, 'total');
  if (total < 0) throw new Error('total must be >= 0');
  const ids = Object.keys(weights).sort();
  const n = ids.length;
  if (n === 0) throw new Error('At least one person is required');
  let W = 0n;
  for (const id of ids) {
    const w = weights[id];
    if (!Number.isSafeInteger(w) || w <= 0) throw new Error('Weights must be positive integers');
    W += BigInt(w);
  }
  const T = BigInt(total);
  const offset = fnv1a(seed) % n;
  const rows = ids.map((id, i) => {
    const num = T * BigInt(weights[id]);
    return { id, base: num / W, rem: num % W, rot: (i - offset + n) % n };
  });
  let assigned = 0n;
  for (const r of rows) assigned += r.base;
  const extra = Number(T - assigned);
  const order = [...rows].sort((a, b) => (a.rem === b.rem ? a.rot - b.rot : a.rem > b.rem ? -1 : 1));
  for (let k = 0; k < extra; k++) order[k].base += 1n;
  const out: Record<string, Minor> = {};
  for (const r of rows) out[r.id] = Number(r.base);
  return out;
}

export function splitEqual(total: Minor, ids: string[], seed = ''): Record<string, Minor> {
  const weights: Record<string, number> = {};
  for (const id of new Set(ids)) weights[id] = 1;
  return splitByWeights(total, weights, seed);
}

export interface ExactCheck {
  ok: boolean;
  assigned: Minor;
  remaining: Minor;
}

export function checkExact(total: Minor, amounts: Record<string, Minor>): ExactCheck {
  let assigned = 0;
  let negative = false;
  for (const v of Object.values(amounts)) {
    assertMinor(v, 'share');
    assigned += v;
    if (v < 0) negative = true;
  }
  return { ok: !negative && assigned === total, assigned, remaining: total - assigned };
}

export function splitExact(total: Minor, amounts: Record<string, Minor>): Record<string, Minor> {
  const c = checkExact(total, amounts);
  if (!c.ok) throw new Error('Exact amounts must add up to the total (difference ' + c.remaining + ')');
  return Object.fromEntries(Object.entries(amounts).filter(([, v]) => v > 0));
}
