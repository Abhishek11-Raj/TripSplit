import { describe, it, expect } from 'vitest';
import { computeBalances, netOf, settle, splitEqual, eligibleIds, isEligible } from '@/lib/finance';
import type { ExpenseLite, MemberLite, Category } from '@/lib/finance';

const trip = { startDate: '2026-12-01', timezone: 'Asia/Kolkata', currency: 'INR' };
const at = (day: number, hour: number) =>
  '2026-12-' + String(day).padStart(2, '0') + 'T' + String(hour).padStart(2, '0') + ':00:00+05:30';

const members: MemberLite[] = [
  { id: 'aman', joinedAt: at(1, 9), leftAt: null },
  { id: 'riya', joinedAt: at(1, 9), leftAt: null },
  { id: 'karan', joinedAt: at(1, 9), leftAt: null },
  { id: 'neha', joinedAt: at(4, 8), leftAt: null },
];

function expense(id: string, paidBy: string, rupees: number, date: string, category: Category): ExpenseLite {
  const amountMinor = rupees * 100;
  const ids = eligibleIds(members, date, trip);
  const shares = splitEqual(amountMinor, ids, id);
  return { id, paidBy, amountMinor, category, date, splits: ids.map((m) => ({ memberId: m, amountMinor: shares[m] })) };
}

const expenses = [
  expense('hotel', 'aman', 9000, '2026-12-01', 'stay'),
  expense('dinner', 'riya', 2400, '2026-12-02', 'food'),
  expense('scooter', 'karan', 1200, '2026-12-04', 'transport'),
];

describe('golden Rajasthan scenario', () => {
  it('excludes Neha from earlier expenses and includes her on Day 4', () => {
    expect(isEligible(members[3], '2026-12-01', trip)).toBe(false);
    expect(isEligible(members[3], '2026-12-02', trip)).toBe(false);
    expect(isEligible(members[3], '2026-12-04', trip)).toBe(true);
  });

  it('computes paid, consumed and net', () => {
    const b = computeBalances(
      members.map((m) => m.id),
      expenses
    );
    expect(b.aman).toEqual({ paid: 900000, consumed: 410000, net: 490000 });
    expect(b.riya).toEqual({ paid: 240000, consumed: 410000, net: -170000 });
    expect(b.karan).toEqual({ paid: 120000, consumed: 410000, net: -290000 });
    expect(b.neha).toEqual({ paid: 0, consumed: 30000, net: -30000 });
  });

  it('settles in three transfers, all to Aman', () => {
    const net = netOf(
      computeBalances(
        members.map((m) => m.id),
        expenses
      )
    );
    expect(settle(net)).toEqual([
      { from: 'karan', to: 'aman', amountMinor: 290000 },
      { from: 'riya', to: 'aman', amountMinor: 170000 },
      { from: 'neha', to: 'aman', amountMinor: 30000 },
    ]);
  });
});
