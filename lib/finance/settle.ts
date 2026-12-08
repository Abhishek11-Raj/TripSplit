import type { Minor, Transfer } from './types';

type Node = { id: string; amt: number };
const byAmount = (a: Node, b: Node) => b.amt - a.amt || (a.id < b.id ? -1 : 1);

/** Greedy: largest creditor against largest debtor. At most n-1 transfers. Always valid. */
export function simplifyGreedy(net: Record<string, Minor>): Transfer[] {
  const creditors: Node[] = [];
  const debtors: Node[] = [];
  for (const id of Object.keys(net).sort()) {
    if (net[id] > 0) creditors.push({ id, amt: net[id] });
    else if (net[id] < 0) debtors.push({ id, amt: -net[id] });
  }
  const out: Transfer[] = [];
  while (creditors.length && debtors.length) {
    creditors.sort(byAmount);
    debtors.sort(byAmount);
    const c = creditors[0];
    const d = debtors[0];
    const x = Math.min(c.amt, d.amt);
    out.push({ from: d.id, to: c.id, amountMinor: x });
    c.amt -= x;
    d.amt -= x;
    if (c.amt === 0) creditors.shift();
    if (d.amt === 0) debtors.shift();
  }
  return out;
}

const MAX_EXACT = 14;

/**
 * Minimum number of transfers. Finds the largest number of disjoint zero-sum groups with a
 * subset DP, then settles each group greedily (a group with no zero-sum part needs size-1 transfers).
 * Falls back to greedy above MAX_EXACT people with a non-zero balance.
 */
export function settle(net: Record<string, Minor>): Transfer[] {
  const total = Object.values(net).reduce((a, b) => a + b, 0);
  if (total !== 0) throw new Error('Balances must sum to zero, got ' + total);
  const ids = Object.keys(net).filter((id) => net[id] !== 0).sort();
  if (ids.length === 0) return [];
  if (ids.length > MAX_EXACT) return sortTransfers(simplifyGreedy(net));

  const n = ids.length;
  const size = 1 << n;
  const sum = new Float64Array(size);
  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    sum[mask] = sum[mask ^ low] + net[ids[31 - Math.clz32(low)]];
  }
  const dp = new Int16Array(size);
  const parent = new Int32Array(size);
  for (let mask = 1; mask < size; mask++) {
    let best = -1;
    let from = 0;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        const prev = mask ^ (1 << i);
        if (dp[prev] > best) {
          best = dp[prev];
          from = prev;
        }
      }
    }
    dp[mask] = best + (sum[mask] === 0 ? 1 : 0);
    parent[mask] = from;
  }

  const out: Transfer[] = [];
  let cur = size - 1;
  let group = 0;
  while (cur) {
    const p = parent[cur];
    group |= cur ^ p;
    cur = p;
    if (sum[cur] === 0) {
      const sub: Record<string, Minor> = {};
      for (let i = 0; i < n; i++) if (group & (1 << i)) sub[ids[i]] = net[ids[i]];
      out.push(...simplifyGreedy(sub));
      group = 0;
    }
  }
  return sortTransfers(out);
}

export function sortTransfers(t: Transfer[]): Transfer[] {
  return [...t].sort((a, b) => b.amountMinor - a.amountMinor || (a.from + a.to < b.from + b.to ? -1 : 1));
}

export function applyTransfers(net: Record<string, Minor>, transfers: Transfer[]): Record<string, Minor> {
  const out = { ...net };
  for (const t of transfers) {
    out[t.from] += t.amountMinor;
    out[t.to] -= t.amountMinor;
  }
  return out;
}
