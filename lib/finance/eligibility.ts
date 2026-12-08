import type { MemberLite, TripLite } from './types';

const formatters = new Map<string, Intl.DateTimeFormat>();

/** ISO instant -> YYYY-MM-DD as seen in the trip timezone. The ONLY place day boundaries are decided. */
export function tripDate(iso: string, tz: string): string {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatters.set(tz, f);
  }
  return f.format(new Date(iso));
}

export function isEligible(m: MemberLite, expenseDate: string, trip: TripLite): boolean {
  const joined = tripDate(m.joinedAt, trip.timezone);
  const horizon = expenseDate > trip.startDate ? expenseDate : trip.startDate;
  if (joined > horizon) return false;
  if (m.leftAt && tripDate(m.leftAt, trip.timezone) < expenseDate) return false;
  return true;
}

export function eligibleIds(members: MemberLite[], expenseDate: string, trip: TripLite): string[] {
  return members.filter((m) => isEligible(m, expenseDate, trip)).map((m) => m.id);
}

const DAY_MS = 86_400_000;
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(date + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
}

/** Day 1 is the trip start date. Values below 1 mean pre-trip. */
export function dayNumber(date: string, startDate: string): number {
  return Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(startDate + 'T00:00:00Z')) / DAY_MS) + 1;
}
