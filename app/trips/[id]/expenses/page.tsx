'use client';
import { useDeferredValue, useMemo, useState } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useTripContext } from '@/components/shared/trip-context';
import { useDeleteExpense, useExpenses } from '@/lib/hooks/useExpenses';
import { ExpenseSheet } from '@/components/expense/expense-sheet';
import { ExpenseDetailSheet } from '@/components/expense/expense-detail-sheet';
import { CATEGORIES, CATEGORY_META } from '@/lib/categories';
import { buildSpendingPace, dayNumber, formatMinor, tripDate, type Category } from '@/lib/finance';
import { expensePerspective } from '@/lib/expense-status';
import { formatDayHeader } from '@/lib/format';
import { friendlyError } from '@/lib/api/errors';
import type { ExpenseRow } from '@/lib/api/expenses';

function FilterPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-[44px] shrink-0 rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer ${
        active
          ? 'bg-primary text-primary-foreground'
          : 'border border-border bg-surface text-foreground hover:bg-muted/60'
      }`}
    >
      {children}
    </button>
  );
}

export default function ExpensesPage() {
  const { trip, members, me, isAdmin, isActive, isClosed } = useTripContext();
  const { data: expenses, isLoading, isError, error, refetch } = useExpenses(trip.id);
  const deleteMut = useDeleteExpense(trip.id);

  const [catFilter, setCatFilter] = useState<Category | 'all'>('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRow | null>(null);
  const [detail, setDetail] = useState<ExpenseRow | null>(null);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m.display_name])), [members]);

  const pace = useMemo(() => {
    if (!expenses) return null;
    return buildSpendingPace({
      expenses: expenses.map((e) => ({
        amountMinor: e.amount_minor,
        date: e.expense_date,
        deletedAt: e.deleted_at,
      })),
      startDate: trip.start_date,
      endDate: trip.end_date,
      today: tripDate(new Date().toISOString(), trip.timezone),
    });
  }, [expenses, trip.start_date, trip.end_date, trip.timezone]);

  const paceLabel = useMemo(() => {
    if (!pace) return '';
    if (pace.phase === 'before') {
      const days = pace.daysUntilStart;
      return days === 1 ? 'Trip starts tomorrow' : `Trip starts in ${days} days`;
    }
    if (pace.phase === 'after') {
      return `Trip ended · ${formatMinor(pace.perDayMinor, trip.currency)} per day across ${pace.totalDays} days`;
    }
    return `Day ${pace.day} of ${pace.totalDays}: ${formatMinor(pace.perDayMinor, trip.currency)} per day so far`;
  }, [pace, trip.currency]);

  const grouped = useMemo(() => {
    if (!expenses) return [];
    const q = deferredSearch.trim().toLowerCase();
    const filtered = expenses.filter((e) => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (mineOnly && me) {
        const inSplit = e.splits.some((s) => s.member_id === me.id);
        if (e.paid_by !== me.id && !inSplit) return false;
      }
      if (q && !e.title.toLowerCase().includes(q) && !(e.notes ?? '').toLowerCase().includes(q)) return false;
      return true;
    });

    const map = new Map<string, { date: string; total: number; items: ExpenseRow[] }>();
    for (const e of filtered) {
      let g = map.get(e.expense_date);
      if (!g) {
        g = { date: e.expense_date, total: 0, items: [] };
        map.set(e.expense_date, g);
      }
      g.total += e.amount_minor;
      g.items.push(e);
    }
    return [...map.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [expenses, catFilter, mineOnly, me, deferredSearch]);

  function openNew() {
    setEditing(null);
    setSheetOpen(true);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-foreground">Expenses</h1>
        {isActive && !isClosed && (
          <Button className="hidden md:inline-flex" onClick={openNew}>
            <Plus className="h-4 w-4" />
            Add expense
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expenses…"
            aria-label="Search expenses"
            className="pl-9"
          />
        </div>

        <div className="space-y-2">
          <div role="group" aria-label="Show expenses for" className="flex flex-wrap gap-1.5">
            <FilterPill active={mineOnly} onClick={() => setMineOnly(true)}>
              Mine
            </FilterPill>
            <FilterPill active={!mineOnly} onClick={() => setMineOnly(false)}>
              All
            </FilterPill>
          </div>

          <div
            role="group"
            aria-label="Filter by category"
            className="flex flex-wrap gap-1.5 border-t border-border/70 pt-2"
          >
            <FilterPill active={catFilter === 'all'} onClick={() => setCatFilter('all')}>
              All categories
            </FilterPill>
            {CATEGORIES.map((c) => (
              <FilterPill key={c} active={catFilter === c} onClick={() => setCatFilter(c)}>
                {CATEGORY_META[c].label}
              </FilterPill>
            ))}
          </div>
        </div>
      </div>

      {!isLoading && !isError && pace && (
        <div className="rounded-xl border border-border bg-surface px-3.5 py-3 shadow-xs">
          <p className="text-sm font-semibold text-foreground">{paceLabel}</p>
          <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
            {formatMinor(pace.totalMinor, trip.currency)} recorded
          </p>
        </div>
      )}

      {/* States */}
      {isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}

      {isError && (
        <div className="rounded-xl border border-border bg-surface p-6 text-center space-y-3">
          <p className="text-sm text-foreground">{friendlyError(error)}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" />
            Retry
          </Button>
        </div>
      )}

      {!isLoading && !isError && expenses && expenses.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center space-y-3">
          <p className="text-sm text-muted-foreground">No expenses yet. Add the first one.</p>
          {isActive && !isClosed && (
            <Button onClick={openNew}>
              <Plus className="h-4 w-4" />
              Add expense
            </Button>
          )}
        </div>
      )}

      {!isLoading && !isError && expenses && expenses.length > 0 && grouped.length === 0 && (
        <div className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted-foreground">
          No expenses match your filters.
        </div>
      )}

      {/* Grouped List */}
      <div className="space-y-5">
        {grouped.map((g) => {
          const dNum = dayNumber(g.date, trip.start_date);
          const prefix = dNum < 1 ? 'Before the trip' : `Day ${dNum}`;
          return (
            <section key={g.date} className="space-y-2">
              <div className="flex items-center justify-between px-1 text-sm font-semibold text-muted-foreground">
                <span>
                  {prefix} · {formatDayHeader(g.date)}
                </span>
                <span className="tabular-nums">{formatMinor(g.total, trip.currency)}</span>
              </div>

              <div className="divide-y divide-border rounded-xl border border-border bg-surface">
                {g.items.map((e) => {
                  const meta = CATEGORY_META[e.category];
                  const Icon = meta.icon;
                  const payerName = memberMap.get(e.paid_by) ?? 'Someone';
                  const hasOverride = e.splits.some((s) => s.override);
                  const perspective = expensePerspective({
                    amountMinor: e.amount_minor,
                    paidBy: e.paid_by,
                    myMemberId: me?.id,
                    splits: e.splits,
                  });
                  const perspectiveText =
                    perspective.kind === 'paid'
                      ? `You get back ${formatMinor(perspective.getBackMinor, trip.currency)}`
                      : perspective.kind === 'your-expense'
                      ? 'Your expense'
                      : perspective.kind === 'owe'
                      ? `You owe ${formatMinor(perspective.shareMinor, trip.currency)}`
                      : 'Not included';
                  const perspectiveClass =
                    perspective.kind === 'paid'
                      ? 'text-positive'
                      : perspective.kind === 'owe'
                      ? 'text-negative'
                      : 'text-muted-foreground';

                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setDetail(e)}
                      className="flex w-full items-center justify-between gap-3 p-3.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${meta.bg}`}>
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-semibold text-foreground">{e.title}</span>
                            {e.is_fixed && <Badge variant="secondary">Pre-booked</Badge>}
                            {hasOverride && <Badge variant="outline">Added by admin</Badge>}
                          </div>
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {payerName} paid · split {e.splits.length} {e.splits.length === 1 ? 'way' : 'ways'}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="text-sm font-bold text-foreground tabular-nums">
                          {formatMinor(e.amount_minor, trip.currency)}
                        </p>
                        <p className={`mt-0.5 text-sm font-semibold tabular-nums ${perspectiveClass}`}>
                          {perspectiveText}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Floating + button */}
      {isActive && !isClosed && (
        <button
          type="button"
          onClick={openNew}
          aria-label="Add expense"
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-lg transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:hidden cursor-pointer"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      <ExpenseSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        trip={trip}
        members={members}
        me={me}
        isAdmin={isAdmin}
        editing={editing}
        onReviewLatest={(latest) => {
          setEditing(latest);
          setSheetOpen(true);
        }}
      />

      <ExpenseDetailSheet
        expense={detail}
        onClose={() => setDetail(null)}
        trip={trip}
        members={members}
        canEdit={Boolean(!isClosed && isActive && detail && (isAdmin || detail.created_by === me?.user_id))}
        onEdit={(e) => {
          setEditing(e);
          setSheetOpen(true);
        }}
        onDelete={(e) => {
          deleteMut.mutate({ id: e.id, version: e.version });
        }}
      />
    </div>
  );
}
