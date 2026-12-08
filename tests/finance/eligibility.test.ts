import { describe, it, expect } from 'vitest';
import { isEligible, tripDate, dayNumber } from '@/lib/finance';

const trip = { startDate: '2026-12-01', timezone: 'Asia/Kolkata', currency: 'INR' };

describe('eligibility', () => {
  it('late joiner: same-day yes, earlier no', () => {
    const m = { id: 'n', joinedAt: '2026-12-04T08:00:00+05:30', leftAt: null };
    expect(isEligible(m, '2026-12-04', trip)).toBe(true);
    expect(isEligible(m, '2026-12-03', trip)).toBe(false);
  });
  it('early leaver: leave day yes, next day no', () => {
    const m = { id: 'k', joinedAt: '2026-12-01T09:00:00+05:30', leftAt: '2026-12-05T14:00:00+05:30' };
    expect(isEligible(m, '2026-12-05', trip)).toBe(true);
    expect(isEligible(m, '2026-12-06', trip)).toBe(false);
  });
  it('pre-trip grace: joined before start covers pre-trip costs, joined after start does not', () => {
    const early = { id: 'e', joinedAt: '2026-11-28T10:00:00+05:30', leftAt: null };
    const late = { id: 'l', joinedAt: '2026-12-02T10:00:00+05:30', leftAt: null };
    expect(isEligible(early, '2026-11-25', trip)).toBe(true);
    expect(isEligible(late, '2026-11-25', trip)).toBe(false);
  });
  it('uses the trip timezone for the day boundary', () => {
    expect(tripDate('2026-12-04T19:00:00Z', 'Asia/Kolkata')).toBe('2026-12-05');
    expect(tripDate('2026-12-04T19:00:00Z', 'UTC')).toBe('2026-12-04');
    const m = { id: 'x', joinedAt: '2026-12-04T19:00:00Z', leftAt: null };
    expect(isEligible(m, '2026-12-04', trip)).toBe(false);
  });
  it('numbers days from the trip start', () => {
    expect(dayNumber('2026-12-01', '2026-12-01')).toBe(1);
    expect(dayNumber('2026-12-06', '2026-12-01')).toBe(6);
    expect(dayNumber('2026-11-30', '2026-12-01')).toBe(0);
  });
});
