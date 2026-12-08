import { describe, it, expect } from 'vitest';
import { buildSummary, eligibleIds, splitEqual, type Category, type ExpenseLite, type MemberLite } from '@/lib/finance';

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

describe('summary', () => {
  it('builds the golden Rajasthan summary for 1 to 6 Dec', () => {
    const s = buildSummary({
      memberIds: members.map((m) => m.id),
      expenses,
      startDate: '2026-12-01',
      endDate: '2026-12-06',
    });

    expect(s.total).toBe(1260000);
    expect(s.byDay).toHaveLength(6);
    expect(s.byDay.map((d) => d.amountMinor)).toEqual([900000, 240000, 0, 120000, 0, 0]);
    expect(s.byCategory.reduce((acc, c) => acc + c.basisPoints, 0)).toBe(10000);
    expect(s.byCategory.map((c) => [c.category, c.basisPoints])).toEqual([
      ['stay', 7143],
      ['food', 1905],
      ['transport', 952],
    ]);
    expect(s.transfers).toEqual([
      { from: 'karan', to: 'aman', amountMinor: 290000 },
      { from: 'riya', to: 'aman', amountMinor: 170000 },
      { from: 'neha', to: 'aman', amountMinor: 30000 },
    ]);
  });
});
