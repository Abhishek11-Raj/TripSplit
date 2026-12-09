import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  parseAmount,
  formatMinor,
  splitEqual,
  splitExact,
  checkExact,
  computeBalances,
  netOf,
  settle,
  simplifyGreedy,
  applyTransfers,
} from '@/lib/finance';

describe('money', () => {
  it('parses without floats', () => {
    expect(parseAmount('1,234.5', 'INR')).toBe(123450);
    expect(parseAmount('0.10', 'INR')).toBe(10);
    expect(parseAmount('19.99', 'USD')).toBe(1999);
    expect(parseAmount('1.005', 'INR')).toBeNull();
    expect(parseAmount('abc', 'INR')).toBeNull();
    expect(parseAmount('0', 'INR')).toBeNull();
    expect(parseAmount('500', 'JPY')).toBe(500);
  });
  it('formats with sign', () => {
    expect(formatMinor(-170000, 'INR')).toContain('1,700');
    expect(formatMinor(-170000, 'INR')).not.toContain('.00');
    expect(formatMinor(490000, 'INR', { sign: true }).startsWith('+')).toBe(true);
  });
});

describe('rounding', () => {
  it('splits 1000.00 over 3 as 33334 / 33333 / 33333', () => {
    const s = splitEqual(100000, ['a', 'b', 'c'], 'x');
    expect(Object.values(s).sort()).toEqual([33333, 33333, 33334]);
    expect(Object.values(s).reduce((a, b) => a + b, 0)).toBe(100000);
  });
  it('rotates who gets the extra unit across different expenses', () => {
    const winners = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const s = splitEqual(100, ['a', 'b', 'c'], 'expense-' + i);
      winners.add(Object.keys(s).find((k) => s[k] === 34)!);
    }
    expect(winners.size).toBe(3);
  });
  it('always sums to the total and differs by at most 1', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1000000000 }), fc.integer({ min: 1, max: 30 }), fc.string(), (total, n, seed) => {
        const ids = Array.from({ length: n }, (_, i) => 'm' + i);
        const vals = Object.values(splitEqual(total, ids, seed));
        expect(vals.reduce((a, b) => a + b, 0)).toBe(total);
        expect(Math.max(...vals) - Math.min(...vals)).toBeLessThanOrEqual(1);
      })
    );
  });
  it('validates exact splits', () => {
    expect(checkExact(1000, { a: 600, b: 300 })).toEqual({ ok: false, assigned: 900, remaining: 100 });
    expect(splitExact(1000, { a: 600, b: 400, c: 0 })).toEqual({ a: 600, b: 400 });
    expect(() => splitExact(1000, { a: 600, b: 300 })).toThrow();
  });
});

describe('settlement', () => {
  it('cancels a circular debt completely', () => {
    const mk = (id: string, paidBy: string, to: string) => ({
      id,
      paidBy,
      amountMinor: 10000,
      category: 'other' as const,
      date: '2026-12-01',
      splits: [{ memberId: to, amountMinor: 10000 }],
    });
    const e = [mk('1', 'a', 'b'), mk('2', 'b', 'c'), mk('3', 'c', 'a')];
    expect(settle(netOf(computeBalances(['a', 'b', 'c'], e)))).toEqual([]);
  });

  it('beats greedy when the group splits into independent sub-groups', () => {
    const net = { A: 6, B: 5, C: -3, D: -3, E: -5 };
    expect(simplifyGreedy(net)).toHaveLength(4);
    expect(settle(net)).toHaveLength(3);
  });

  const expenseArb = (n: number) =>
    fc.record({
      payer: fc.integer({ min: 0, max: n - 1 }),
      amount: fc.integer({ min: 1, max: 5000000 }),
      who: fc.uniqueArray(fc.integer({ min: 0, max: n - 1 }), { minLength: 1, maxLength: n }),
    });

  it('property: nets sum to 0, transfers zero everyone, count is minimal-ish', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 9 }).chain((n) => fc.tuple(fc.constant(n), fc.array(expenseArb(n), { minLength: 1, maxLength: 25 }))),
        ([n, list]) => {
          const ids = Array.from({ length: n }, (_, i) => 'p' + i);
          const expenses = list.map((e, i) => {
            const people = e.who.map((w) => ids[w]);
            const shares = splitEqual(e.amount, people, 'e' + i);
            return {
              id: 'e' + i,
              paidBy: ids[e.payer],
              amountMinor: e.amount,
              category: 'other' as const,
              date: '2026-12-01',
              splits: people.map((p) => ({ memberId: p, amountMinor: shares[p] })),
            };
          });
          const net = netOf(computeBalances(ids, expenses));
          expect(Object.values(net).reduce((a, b) => a + b, 0)).toBe(0);
          const transfers = settle(net);
          const after = applyTransfers(net, transfers);
          expect(Object.values(after).every((v) => v === 0)).toBe(true);
          const nonZero = Object.values(net).filter((v) => v !== 0).length;
          expect(transfers.length).toBeLessThanOrEqual(Math.max(0, nonZero - 1));
          expect(transfers.length).toBeLessThanOrEqual(simplifyGreedy(net).length);
        }
      )
    );
  });
});
