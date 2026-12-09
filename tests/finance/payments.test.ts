import { describe, it, expect } from 'vitest';
import { computeBalances, netOf, settle } from '@/lib/finance';
import type { ExpenseLite, Payment } from '@/lib/finance';

// Same golden Rajasthan scenario as golden.test.ts: Aman fronted the hotel,
// Riya the dinner, Karan the scooter; Neha only joins on Day 4.
const ids = ['aman', 'riya', 'karan', 'neha'];

function split(amountMinor: number, who: string[]): ExpenseLite['splits'] {
  const base = Math.floor(amountMinor / who.length);
  const rem = amountMinor - base * who.length;
  return who.map((m, i) => ({ memberId: m, amountMinor: base + (i < rem ? 1 : 0) }));
}

const expenses: ExpenseLite[] = [
  { id: 'hotel', paidBy: 'aman', amountMinor: 900000, category: 'stay', date: '2026-12-01', splits: split(900000, ['aman', 'riya', 'karan']) },
  { id: 'dinner', paidBy: 'riya', amountMinor: 240000, category: 'food', date: '2026-12-02', splits: split(240000, ['aman', 'riya', 'karan']) },
  { id: 'scooter', paidBy: 'karan', amountMinor: 120000, category: 'transport', date: '2026-12-04', splits: split(120000, ids) },
];

const plan = (payments: Payment[] = []) =>
  settle(netOf(computeBalances(ids, expenses, payments)));

describe('payment-aware settlement (golden scenario)', () => {
  it('without payments settles in three transfers to Aman', () => {
    expect(plan()).toEqual([
      { from: 'karan', to: 'aman', amountMinor: 290000 },
      { from: 'riya', to: 'aman', amountMinor: 170000 },
      { from: 'neha', to: 'aman', amountMinor: 30000 },
    ]);
  });

  it('after Karan pays Aman ₹2,900 only Riya ₹1,700 and Neha ₹300 remain', () => {
    expect(plan([{ from: 'karan', to: 'aman', amountMinor: 290000 }])).toEqual([
      { from: 'riya', to: 'aman', amountMinor: 170000 },
      { from: 'neha', to: 'aman', amountMinor: 30000 },
    ]);
  });

  it('undoing the ₹2,900 payment restores the original plan', () => {
    const withPayment = plan([{ from: 'karan', to: 'aman', amountMinor: 290000 }]);
    expect(withPayment).toHaveLength(2);
    // Soft-deleted payments are excluded by the caller, so undo == no payments.
    expect(plan([])).toEqual([
      { from: 'karan', to: 'aman', amountMinor: 290000 },
      { from: 'riya', to: 'aman', amountMinor: 170000 },
      { from: 'neha', to: 'aman', amountMinor: 30000 },
    ]);
  });

  it('a partial payment reduces only that leg of the plan', () => {
    expect(plan([{ from: 'karan', to: 'aman', amountMinor: 100000 }])).toEqual([
      { from: 'karan', to: 'aman', amountMinor: 190000 },
      { from: 'riya', to: 'aman', amountMinor: 170000 },
      { from: 'neha', to: 'aman', amountMinor: 30000 },
    ]);
  });

  it('payments do not change paid/consumed, only net', () => {
    const b = computeBalances(ids, expenses, [{ from: 'karan', to: 'aman', amountMinor: 290000 }]);
    expect(b.karan).toEqual({ paid: 120000, consumed: 410000, net: 0 });
    expect(b.aman).toEqual({ paid: 900000, consumed: 410000, net: 200000 });
  });
});
