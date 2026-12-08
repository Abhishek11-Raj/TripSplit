import { addDays, dayNumber } from './eligibility';
import { computeBalances, netOf } from './balances';
import { settle } from './settle';
import { splitByWeights } from './split';
import type { Category, ExpenseLite, Minor, Payment, Transfer } from './types';

const CATEGORIES: Category[] = ['stay', 'food', 'transport', 'activities', 'shopping', 'other'];
const MAX_SPAN_DAYS = 120;

export interface Summary {
  total: Minor;
  count: number;
  perPerson: { memberId: string; paid: Minor; consumed: Minor; net: Minor }[];
  byCategory: { category: Category; amountMinor: Minor; basisPoints: number }[];
  byDay: { date: string; day: number; amountMinor: Minor }[];
  transfers: Transfer[];
}

export function buildSummary(a: {
  memberIds: string[];
  expenses: ExpenseLite[];
  payments?: Payment[];
  startDate: string;
  endDate: string;
}): Summary {
  const total = a.expenses.reduce((s, e) => s + e.amountMinor, 0);
  const balances = computeBalances(a.memberIds, a.expenses, a.payments ?? []);

  const catTotals = new Map<Category, number>();
  for (const e of a.expenses) catTotals.set(e.category, (catTotals.get(e.category) ?? 0) + e.amountMinor);
  const present = CATEGORIES.filter((c) => (catTotals.get(c) ?? 0) > 0);
  const bps = present.length
    ? splitByWeights(10000, Object.fromEntries(present.map((c) => [c, catTotals.get(c)!])), 'categories')
    : {};
  const byCategory = present
    .map((c) => ({ category: c, amountMinor: catTotals.get(c)!, basisPoints: bps[c] }))
    .sort((x, y) => y.amountMinor - x.amountMinor);

  const perDay = new Map<string, number>();
  for (const e of a.expenses) perDay.set(e.date, (perDay.get(e.date) ?? 0) + e.amountMinor);
  const dates = [...perDay.keys()].sort();
  const from = dates.length && dates[0] < a.startDate ? dates[0] : a.startDate;
  const to = dates.length && dates[dates.length - 1] > a.endDate ? dates[dates.length - 1] : a.endDate;
  const span = dayNumber(to, from);
  const days: string[] = [];
  if (span <= MAX_SPAN_DAYS) {
    for (let i = 0; i < span; i++) days.push(addDays(from, i));
  } else {
    days.push(...new Set([a.startDate, a.endDate, ...dates]));
  }
  days.sort();
  const byDay = days.map((d) => ({ date: d, day: dayNumber(d, a.startDate), amountMinor: perDay.get(d) ?? 0 }));

  return {
    total,
    count: a.expenses.length,
    perPerson: a.memberIds.map((id) => ({ memberId: id, ...balances[id] })),
    byCategory,
    byDay,
    transfers: settle(netOf(balances)),
  };
}
