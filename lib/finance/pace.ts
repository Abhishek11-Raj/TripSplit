import { dayNumber } from './eligibility';
import type { Minor } from './types';

export interface PaceExpenseInput {
  amountMinor: Minor;
  date: string;
  /** Soft-deleted expenses are ignored if a caller passes them in. */
  deletedAt?: string | null;
}

export interface SpendingPace {
  phase: 'before' | 'during' | 'after';
  /** Current trip day while the trip is running. */
  day: number;
  totalDays: number;
  daysElapsed: number;
  totalMinor: Minor;
  perDayMinor: Minor;
  daysUntilStart: number;
}

/**
 * Pure spending-pace calculation. `today` is a YYYY-MM-DD date in the trip
 * timezone, so callers decide the clock and this stays deterministic.
 */
export function buildSpendingPace(a: {
  expenses: readonly PaceExpenseInput[];
  startDate: string;
  endDate: string;
  today: string;
}): SpendingPace {
  const totalDays = Math.max(1, dayNumber(a.endDate, a.startDate));
  const totalMinor = a.expenses.filter((e) => !e.deletedAt).reduce((sum, e) => sum + e.amountMinor, 0);

  if (a.today < a.startDate) {
    return {
      phase: 'before',
      day: 0,
      totalDays,
      daysElapsed: 0,
      totalMinor,
      perDayMinor: 0,
      daysUntilStart: Math.max(0, dayNumber(a.startDate, a.today) - 1),
    };
  }

  if (a.today > a.endDate) {
    return {
      phase: 'after',
      day: totalDays,
      totalDays,
      daysElapsed: totalDays,
      totalMinor,
      perDayMinor: Math.round(totalMinor / totalDays),
      daysUntilStart: 0,
    };
  }

  const day = Math.min(Math.max(dayNumber(a.today, a.startDate), 1), totalDays);
  return {
    phase: 'during',
    day,
    totalDays,
    daysElapsed: day,
    totalMinor,
    perDayMinor: Math.round(totalMinor / day),
    daysUntilStart: 0,
  };
}
