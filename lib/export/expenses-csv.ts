import { dayNumber, formatMinorPlain, type Category, type Minor } from '@/lib/finance';

export interface CsvMember {
  id: string;
  name: string;
}

export interface CsvExpense {
  id: string;
  title: string;
  amountMinor: Minor;
  category: Category;
  date: string;
  paidBy: string;
  /** The recorded expense_splits rows, exactly as stored. */
  splits: { memberId: string; amountMinor: Minor }[];
  /** Soft-deleted rows are skipped even if a caller passes them in. */
  deletedAt?: string | null;
}

export interface ExpensesCsvOptions {
  members: CsvMember[];
  expenses: CsvExpense[];
  startDate: string;
  currency: string;
  categoryLabels: Record<Category, string>;
}

export interface ExpensesCsvResult {
  csv: string;
  rowCount: number;
}

/** RFC 4180 escaping: quote commas, quotes and newlines; double inner quotes. */
export function csvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return '"' + value.replace(/"/g, '""') + '"';
  }
  return value;
}

export function csvFilename(tripName: string): string {
  const cleaned = tripName
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return `TripSplit-${cleaned || 'Trip'}.csv`;
}

export function buildExpensesCsv(options: ExpensesCsvOptions): ExpensesCsvResult {
  const { members, expenses, startDate, currency, categoryLabels } = options;
  const memberIds = members.map((m) => m.id);
  const nameById = new Map(members.map((m) => [m.id, m.name]));

  const header = ['Date', 'Day number', 'Expense title', 'Category', 'Amount', 'Paid by', ...members.map((m) => m.name)];

  const active = expenses
    .filter((e) => !e.deletedAt)
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)));

  const rows = active.map((e) => {
    const shares = new Map(e.splits.map((s) => [s.memberId, s.amountMinor]));
    return [
      e.date,
      String(dayNumber(e.date, startDate)),
      e.title,
      categoryLabels[e.category] ?? e.category,
      formatMinorPlain(e.amountMinor, currency),
      nameById.get(e.paidBy) ?? 'Unknown member',
      ...memberIds.map((id) => (shares.has(id) ? formatMinorPlain(shares.get(id)!, currency) : '')),
    ];
  });

  const csv = [header, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n') + '\r\n';
  return { csv, rowCount: rows.length };
}
