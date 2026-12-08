import { describe, expect, it } from 'vitest';
import { buildBudgetOverview, buildSpendingPace, formatMinor, type BudgetExpenseInput } from '@/lib/finance';

const exp = (category: BudgetExpenseInput['category'], amountMinor: number, deletedAt: string | null = null) => ({
  category,
  amountMinor,
  deletedAt,
});

describe('buildBudgetOverview', () => {
  it('sums multiple expenses per category and computes remaining budget', () => {
    const rows = buildBudgetOverview(
      [exp('food', 200000), exp('food', 220000), exp('stay', 750000)],
      [{ category: 'food', amountMinor: 600000 }]
    );

    const food = rows.find((r) => r.category === 'food')!;
    expect(food.actualMinor).toBe(420000);
    expect(food.budgetMinor).toBe(600000);
    expect(food.remainingMinor).toBe(180000);
    expect(food.overBudgetMinor).toBe(0);
    expect(food.percentUsed).toBe(70);
    expect(food.status).toBe('ok');

    const stay = rows.find((r) => r.category === 'stay')!;
    expect(stay.actualMinor).toBe(750000);
    expect(stay.budgetMinor).toBeNull();
    expect(stay.remainingMinor).toBeNull();
    expect(stay.percentUsed).toBeNull();
    expect(stay.status).toBe('unbudgeted');
  });

  it('reports over-budget amounts and status', () => {
    const [hotel] = buildBudgetOverview([exp('stay', 750000)], [{ category: 'stay', amountMinor: 700000 }]);

    expect(hotel.remainingMinor).toBe(0);
    expect(hotel.overBudgetMinor).toBe(50000);
    expect(hotel.percentUsed).toBe(107);
    expect(hotel.status).toBe('over');
  });

  it('flags spending at or above the near-limit threshold', () => {
    const [near] = buildBudgetOverview([exp('food', 80000)], [{ category: 'food', amountMinor: 100000 }]);
    const [below] = buildBudgetOverview([exp('food', 79999)], [{ category: 'food', amountMinor: 100000 }]);

    expect(near.percentUsed).toBe(80);
    expect(near.status).toBe('near');
    expect(below.percentUsed).toBe(80);
    expect(below.status).toBe('near');
    expect(buildBudgetOverview([exp('food', 79000)], [{ category: 'food', amountMinor: 100000 }])[0].status).toBe('ok');
  });

  it('handles a zero budget with and without spending', () => {
    const [noSpend] = buildBudgetOverview([], [{ category: 'food', amountMinor: 0 }]);
    expect(noSpend.actualMinor).toBe(0);
    expect(noSpend.remainingMinor).toBe(0);
    expect(noSpend.overBudgetMinor).toBe(0);
    expect(noSpend.percentUsed).toBe(0);
    expect(noSpend.status).toBe('ok');

    const [spent] = buildBudgetOverview([exp('food', 50000)], [{ category: 'food', amountMinor: 0 }]);
    expect(spent.overBudgetMinor).toBe(50000);
    expect(spent.percentUsed).toBeNull();
    expect(spent.status).toBe('over');
  });

  it('shows a budget-only category with zero actual spending', () => {
    const [row] = buildBudgetOverview([], [{ category: 'transport', amountMinor: 250000 }]);

    expect(row.actualMinor).toBe(0);
    expect(row.remainingMinor).toBe(250000);
    expect(row.percentUsed).toBe(0);
    expect(row.status).toBe('ok');
  });

  it('ignores soft-deleted expenses', () => {
    const rows = buildBudgetOverview(
      [exp('food', 100000, '2026-12-02T00:00:00Z'), exp('food', 40000)],
      [{ category: 'food', amountMinor: 100000 }]
    );

    expect(rows[0].actualMinor).toBe(40000);
    expect(rows[0].remainingMinor).toBe(60000);
  });

  it('returns one ordered row per category that has spend or a budget', () => {
    const rows = buildBudgetOverview(
      [exp('shopping', 1000), exp('stay', 2000)],
      [{ category: 'food', amountMinor: 3000 }]
    );

    expect(rows.map((r) => r.category)).toEqual(['stay', 'food', 'shopping']);
    expect(buildBudgetOverview([], [])).toEqual([]);
  });

  it('can include all categories so an admin can set a first budget', () => {
    const rows = buildBudgetOverview([], [], true);

    expect(rows.map((r) => r.category)).toEqual([
      'stay',
      'food',
      'transport',
      'activities',
      'shopping',
      'other',
    ]);
    expect(rows.every((r) => r.actualMinor === 0 && r.budgetMinor === null)).toBe(true);
  });

  it('keeps minor-unit math independent of currency display precision', () => {
    const [row] = buildBudgetOverview([exp('food', 420000)], [{ category: 'food', amountMinor: 600000 }]);

    expect(row.actualMinor).toBe(420000);
    expect(row.remainingMinor).toBe(180000);
    expect(formatMinor(420000, 'INR')).toContain('4,200');
    expect(formatMinor(420, 'JPY')).toContain('420');
  });
});

describe('buildSpendingPace', () => {
  const expenses = [
    { amountMinor: 210000, date: '2026-12-01' },
    { amountMinor: 210000, date: '2026-12-02' },
    { amountMinor: 210000, date: '2026-12-03' },
  ];

  it('reports the current day and per-day spend during the trip', () => {
    const pace = buildSpendingPace({
      expenses,
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      today: '2026-12-03',
    });

    expect(pace).toEqual({
      phase: 'during',
      day: 3,
      totalDays: 6,
      daysElapsed: 3,
      totalMinor: 630000,
      perDayMinor: 210000,
      daysUntilStart: 0,
    });
  });

  it('excludes soft-deleted expenses from the pace', () => {
    const pace = buildSpendingPace({
      expenses: [...expenses, { amountMinor: 999999, date: '2026-12-02', deletedAt: '2026-12-03T00:00:00Z' }],
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      today: '2026-12-03',
    });

    expect(pace.totalMinor).toBe(630000);
    expect(pace.perDayMinor).toBe(210000);
  });

  it('does not divide by zero before the trip starts', () => {
    const pace = buildSpendingPace({
      expenses: [],
      startDate: '2026-12-10',
      endDate: '2026-12-15',
      today: '2026-12-08',
    });

    expect(pace.phase).toBe('before');
    expect(pace.day).toBe(0);
    expect(pace.daysElapsed).toBe(0);
    expect(pace.perDayMinor).toBe(0);
    expect(pace.daysUntilStart).toBe(2);
  });

  it('uses the full trip length after the trip ends', () => {
    const pace = buildSpendingPace({
      expenses,
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      today: '2026-12-10',
    });

    expect(pace.phase).toBe('after');
    expect(pace.day).toBe(6);
    expect(pace.daysElapsed).toBe(6);
    expect(pace.perDayMinor).toBe(105000);
  });

  it('handles the first and last trip days and single-day trips', () => {
    expect(
      buildSpendingPace({ expenses, startDate: '2026-12-01', endDate: '2026-12-06', today: '2026-12-01' }).day
    ).toBe(1);
    expect(
      buildSpendingPace({ expenses, startDate: '2026-12-01', endDate: '2026-12-06', today: '2026-12-06' }).day
    ).toBe(6);
    const oneDay = buildSpendingPace({
      expenses,
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      today: '2026-12-01',
    });
    expect(oneDay.totalDays).toBe(1);
    expect(oneDay.day).toBe(1);
    expect(oneDay.perDayMinor).toBe(630000);
  });
});
