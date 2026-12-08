import { describe, expect, it } from 'vitest';
import { formatMinorPlain, type Category } from '@/lib/finance';
import {
  buildExpensesCsv,
  csvField,
  csvFilename,
  type CsvExpense,
  type CsvMember,
} from '@/lib/export/expenses-csv';

const LABELS: Record<Category, string> = {
  stay: 'Stay',
  food: 'Food',
  transport: 'Transport',
  activities: 'Activities',
  shopping: 'Shopping',
  other: 'Other',
};

function expense(overrides: Partial<CsvExpense> & { id: string }): CsvExpense {
  return {
    title: 'Expense',
    amountMinor: 10000,
    category: 'food',
    date: '2026-12-01',
    paidBy: 'a',
    splits: [],
    ...overrides,
  };
}

function build(params: {
  members: CsvMember[];
  expenses: CsvExpense[];
  startDate?: string;
  currency?: string;
}) {
  return buildExpensesCsv({
    members: params.members,
    expenses: params.expenses,
    startDate: params.startDate ?? '2026-12-01',
    currency: params.currency ?? 'INR',
    categoryLabels: LABELS,
  });
}

const twoMembers: CsvMember[] = [
  { id: 'a', name: 'Aman' },
  { id: 'b', name: 'Riya' },
];

describe('buildExpensesCsv', () => {
  it('generates the header and one row per active expense', () => {
    const result = build({
      members: twoMembers,
      expenses: [
        expense({
          id: 'e1',
          title: 'Hotel',
          amountMinor: 900000,
          category: 'stay',
          date: '2026-12-01',
          paidBy: 'a',
          splits: [
            { memberId: 'a', amountMinor: 450000 },
            { memberId: 'b', amountMinor: 450000 },
          ],
        }),
      ],
    });

    expect(result.rowCount).toBe(1);
    expect(result.csv).toBe(
      'Date,Day number,Expense title,Category,Amount,Paid by,Aman,Riya\r\n' +
        '2026-12-01,1,Hotel,Stay,9000.00,Aman,4500.00,4500.00\r\n'
    );
  });

  it('handles multiple members and different recorded shares without redistributing', () => {
    const members: CsvMember[] = [
      { id: 'a', name: 'Aman' },
      { id: 'b', name: 'Riya' },
      { id: 'c', name: 'Karan' },
    ];
    const result = build({
      members,
      expenses: [
        expense({
          id: 'e1',
          title: 'Scooter',
          amountMinor: 10000,
          category: 'transport',
          paidBy: 'b',
          splits: [
            { memberId: 'a', amountMinor: 3333 },
            { memberId: 'b', amountMinor: 3334 },
            { memberId: 'c', amountMinor: 3333 },
          ],
        }),
        expense({
          id: 'e2',
          title: 'Only two people',
          amountMinor: 5000,
          category: 'food',
          paidBy: 'a',
          splits: [
            { memberId: 'a', amountMinor: 2500 },
            { memberId: 'c', amountMinor: 2500 },
          ],
        }),
      ],
    });

    const lines = result.csv.split('\r\n');
    expect(lines[0]).toBe('Date,Day number,Expense title,Category,Amount,Paid by,Aman,Riya,Karan');
    expect(lines[1]).toBe('2026-12-01,1,Scooter,Transport,100.00,Riya,33.33,33.34,33.33');
    expect(lines[2]).toBe('2026-12-01,1,Only two people,Food,50.00,Aman,25.00,,25.00');
    expect(result.rowCount).toBe(2);
  });

  it('preserves recorded zero shares and leaves non-participants blank', () => {
    const members: CsvMember[] = [
      { id: 'a', name: 'Aman' },
      { id: 'b', name: 'Riya' },
      { id: 'c', name: 'Karan' },
    ];
    const result = build({
      members,
      expenses: [
        expense({
          id: 'e1',
          title: 'Zero share',
          amountMinor: 1000,
          paidBy: 'a',
          splits: [
            { memberId: 'a', amountMinor: 0 },
            { memberId: 'b', amountMinor: 1000 },
          ],
        }),
      ],
    });

    expect(result.csv.split('\r\n')[1]).toBe('2026-12-01,1,Zero share,Food,10.00,Aman,0.00,10.00,');
  });

  it('keeps Unicode member names and expense titles intact', () => {
    const members: CsvMember[] = [
      { id: 'a', name: 'José' },
      { id: 'b', name: '张伟' },
    ];
    const result = build({
      members,
      expenses: [
        expense({
          id: 'e1',
          title: 'Café ☕ dinner',
          amountMinor: 1999,
          paidBy: 'b',
          splits: [
            { memberId: 'a', amountMinor: 999 },
            { memberId: 'b', amountMinor: 1000 },
          ],
        }),
      ],
    });

    const lines = result.csv.split('\r\n');
    expect(lines[0]).toBe('Date,Day number,Expense title,Category,Amount,Paid by,José,张伟');
    expect(lines[1]).toBe('2026-12-01,1,Café ☕ dinner,Food,19.99,张伟,9.99,10.00');
  });

  it('quotes fields containing commas', () => {
    const result = build({
      members: twoMembers,
      expenses: [expense({ id: 'e1', title: 'Dinner, drinks', splits: [{ memberId: 'a', amountMinor: 10000 }] })],
    });

    expect(result.csv).toContain('2026-12-01,1,"Dinner, drinks",Food,100.00,Aman,100.00,\r\n');
  });

  it('quotes and doubles quotes, and preserves embedded newlines', () => {
    const members: CsvMember[] = [
      { id: 'a', name: 'Pat, "PJ"' },
      { id: 'b', name: 'Riya' },
    ];
    const result = build({
      members,
      expenses: [
        expense({
          id: 'e1',
          title: 'He said "hi"\nThen left',
          paidBy: 'a',
          splits: [{ memberId: 'a', amountMinor: 10000 }],
        }),
      ],
    });

    expect(result.csv).toContain('Paid by,"Pat, ""PJ""",Riya\r\n');
    expect(result.csv).toContain(',"He said ""hi""\nThen left",');
  });

  it('returns a headers-only CSV for an empty expense list', () => {
    const result = build({ members: twoMembers, expenses: [] });

    expect(result.rowCount).toBe(0);
    expect(result.csv).toBe('Date,Day number,Expense title,Category,Amount,Paid by,Aman,Riya\r\n');
  });

  it('skips soft-deleted expenses and sorts rows by date', () => {
    const result = build({
      members: twoMembers,
      startDate: '2026-12-01',
      expenses: [
        expense({ id: 'e-late', title: 'Late', date: '2026-12-04', deletedAt: null }),
        expense({ id: 'e-pre', title: 'Pre', date: '2026-11-30', deletedAt: null }),
        expense({ id: 'e-gone', title: 'Gone', date: '2026-12-02', deletedAt: '2026-12-03T00:00:00Z' }),
      ],
    });

    const lines = result.csv.split('\r\n');
    expect(result.rowCount).toBe(2);
    expect(lines[1]).toContain(',0,Pre,');
    expect(lines[2]).toContain(',4,Late,');
    expect(result.csv).not.toContain('Gone');
  });
});

describe('formatMinorPlain', () => {
  it('converts minor units to exact major-unit decimal strings', () => {
    expect(formatMinorPlain(126000, 'INR')).toBe('1260.00');
    expect(formatMinorPlain(1, 'INR')).toBe('0.01');
    expect(formatMinorPlain(0, 'INR')).toBe('0.00');
    expect(formatMinorPlain(1000, 'JPY')).toBe('1000');
    expect(formatMinorPlain(-5, 'USD')).toBe('-0.05');
    expect(formatMinorPlain(Number.MAX_SAFE_INTEGER, 'INR')).toBe('90071992547409.91');
  });
});

describe('csvField', () => {
  it('leaves safe fields alone and escapes commas, quotes and newlines', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('a"b')).toBe('"a""b"');
    expect(csvField('a\nb')).toBe('"a\nb"');
    expect(csvField('a\r\nb')).toBe('"a\r\nb"');
  });
});

describe('csvFilename', () => {
  it('builds a safe TripSplit filename from the trip name', () => {
    expect(csvFilename('Delhi Trip')).toBe('TripSplit-Delhi-Trip.csv');
    expect(csvFilename('  Goa / Beach  ')).toBe('TripSplit-Goa-Beach.csv');
    expect(csvFilename('Delhi: Trip?')).toBe('TripSplit-Delhi-Trip.csv');
    expect(csvFilename('')).toBe('TripSplit-Trip.csv');
    expect(csvFilename('德里的旅行')).toBe('TripSplit-德里的旅行.csv');
  });
});
