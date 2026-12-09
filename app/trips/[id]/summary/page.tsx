'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Copy, Download, LockOpen, RefreshCw, Table } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { BudgetOverview } from '@/components/budget/budget-overview';
import { useTripContext } from '@/components/shared/trip-context';
import { useExpenses } from '@/lib/hooks/useExpenses';
import { usePayments } from '@/lib/hooks/usePayments';
import { toLite } from '@/lib/api/expenses';
import { toPayment } from '@/lib/api/payments';
import { reopenTrip } from '@/lib/api/trips';
import { friendlyError } from '@/lib/api/errors';
import { qk } from '@/lib/api/keys';
import { CATEGORIES, CATEGORY_META } from '@/lib/categories';
import { buildSummary, formatMinor, type Category } from '@/lib/finance';
import { formatShortDate } from '@/lib/format';
import { buildExpensesCsv, csvFilename } from '@/lib/export/expenses-csv';
import { downloadTextFile } from '@/lib/export/download';

const CATEGORY_LABELS = Object.fromEntries(
  CATEGORIES.map((c) => [c, CATEGORY_META[c].label])
) as Record<Category, string>;

const SUMMARY_SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'categories', label: 'Categories' },
  { id: 'days', label: 'Days' },
  { id: 'paid-vs-used', label: 'Paid vs used' },
  { id: 'settle', label: 'Settle' },
] as const;

const CategoryDonut = dynamic(() => import('@/components/charts/CategoryDonut'), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full" />,
});

const DayBars = dynamic(() => import('@/components/charts/DayBars'), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full" />,
});

export default function SummaryPage() {
  const { trip, members, isAdmin, isClosed } = useTripContext();
  const expensesQ = useExpenses(trip.id);
  const paymentsQ = usePayments(trip.id);
  const expenses = expensesQ.data;
  const payments = paymentsQ.data;
  const isLoading = expensesQ.isLoading || paymentsQ.isLoading;
  const isError = expensesQ.isError || paymentsQ.isError;
  const error = expensesQ.error ?? paymentsQ.error;
  const refetch = () => {
    expensesQ.refetch();
    paymentsQ.refetch();
  };
  const qc = useQueryClient();
  const router = useRouter();

  const [catTable, setCatTable] = useState(false);
  const [dayTable, setDayTable] = useState(false);
  const [reopenConfirm, setReopenConfirm] = useState(false);
  const [reopening, setReopening] = useState(false);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m.display_name])), [members]);

  const summary = useMemo(() => {
    if (!expenses || !payments) return null;
    return buildSummary({
      memberIds: members.map((m) => m.id),
      expenses: expenses.map(toLite),
      payments: payments.map(toPayment),
      startDate: trip.start_date,
      endDate: trip.end_date,
    });
  }, [expenses, payments, members, trip.start_date, trip.end_date]);

  const [activeSection, setActiveSection] = useState<string>('overview');
  const navRef = useRef<HTMLElement | null>(null);
  const [scrollOffset, setScrollOffset] = useState(132);

  useEffect(() => {
    if (!summary) return;
    const nav = navRef.current;
    const header = document.querySelector<HTMLElement>('[data-trip-header]');
    if (!nav || !header) return;
    const root = document.documentElement;

    const update = () => {
      const next = Math.round(header.getBoundingClientRect().height + nav.getBoundingClientRect().height + 8);
      root.style.setProperty('--trip-scroll-offset', `${next}px`);
      setScrollOffset((prev) => (prev === next ? prev : next));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    observer.observe(nav);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      root.style.setProperty('--trip-scroll-offset', '10rem');
    };
  }, [summary]);

  useEffect(() => {
    if (!summary) return;
    let frame = 0;

    const update = () => {
      frame = 0;
      let current: string = SUMMARY_SECTIONS[0].id;
      for (const section of SUMMARY_SECTIONS) {
        const el = document.getElementById(section.id);
        if (el && el.getBoundingClientRect().top <= scrollOffset) current = section.id;
      }
      setActiveSection(current);
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [summary, scrollOffset]);

  async function handleCopySummary() {
    if (!summary) return;
    const lines = [
      `${trip.name} (${formatShortDate(trip.start_date)} – ${formatShortDate(trip.end_date)})`,
      `Total: ${formatMinor(summary.total, trip.currency)}`,
      '',
      'Settlement:',
      ...(summary.transfers.length
        ? summary.transfers.map(
            (t) =>
              `${memberMap.get(t.from) ?? 'Member'} pays ${memberMap.get(t.to) ?? 'Member'} ${formatMinor(
                t.amountMinor,
                trip.currency
              )}`
          )
        : ['Everyone is settled up.']),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.success('Summary copied');
    } catch {
      toast.error('Could not copy summary');
    }
  }

  function handleExportCsv() {
    if (!expenses) return;
    try {
      const { csv, rowCount } = buildExpensesCsv({
        members: members.map((m) => ({ id: m.id, name: m.display_name })),
        expenses: expenses.map((r) => ({
          id: r.id,
          title: r.title,
          amountMinor: r.amount_minor,
          category: r.category,
          date: r.expense_date,
          paidBy: r.paid_by,
          splits: r.splits.map((s) => ({ memberId: s.member_id, amountMinor: s.amount_minor })),
          deletedAt: r.deleted_at,
        })),
        startDate: trip.start_date,
        currency: trip.currency,
        categoryLabels: CATEGORY_LABELS,
      });
      if (rowCount === 0) {
        toast('No expenses to export yet');
        return;
      }
      downloadTextFile(csvFilename(trip.name), csv, 'text/csv;charset=utf-8');
      toast.success(`Exported ${rowCount} ${rowCount === 1 ? 'expense' : 'expenses'}`);
    } catch {
      toast.error('Could not export CSV');
    }
  }

  async function handleReopen() {
    setReopening(true);
    try {
      await reopenTrip(trip.id);
      await qc.invalidateQueries({ queryKey: qk.trip(trip.id) });
      await qc.invalidateQueries({ queryKey: qk.myTrips });
      setReopenConfirm(false);
      toast.success('Trip reopened');
      router.push(`/trips/${trip.id}/expenses`);
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setReopening(false);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-xl border border-border bg-surface p-6 text-center space-y-3">
        <p className="text-sm text-foreground">{friendlyError(error)}</p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  }

  if (!summary) return null;

  const numDays = Math.max(1, summary.byDay.length);
  const avgPerDay = Math.round(summary.total / numDays);
  const maxConsumed = Math.max(...summary.perPerson.map((p) => p.consumed), 1);

  return (
    <div className="space-y-6">
      {!isClosed && (
        <div className="rounded-xl border border-primary/30 bg-primary-soft px-4 py-2.5 text-sm font-semibold text-primary">
          Preview: the trip is still open, so numbers can change.
        </div>
      )}

      {/* Sticky navigation chips */}
      <nav
        ref={navRef}
        aria-label="Summary sections"
        style={{ top: 'var(--trip-header-height)' }}
        className="sticky z-20 -mx-4 flex gap-1.5 overflow-x-auto border-y border-border/70 bg-background/95 px-4 py-2 backdrop-blur"
      >
        {SUMMARY_SECTIONS.map((c) => {
          const active = activeSection === c.id;
          return (
            <a
              key={c.id}
              href={`#${c.id}`}
              aria-current={active ? 'location' : undefined}
              className={`inline-flex min-h-[44px] shrink-0 items-center rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-surface text-foreground hover:bg-muted/60'
              }`}
            >
              {c.label}
            </a>
          );
        })}
      </nav>

      {/* 1. Hero card */}
      <section id="overview" className="scroll-mt-[var(--trip-scroll-offset)] rounded-xl border border-border bg-surface p-5 shadow-xs">
        <p className="text-sm font-semibold text-muted-foreground">
          {formatShortDate(trip.start_date)} – {formatShortDate(trip.end_date)} ·{' '}
          {trip.closed_at ? `Closed on ${formatShortDate(trip.closed_at.slice(0, 10))}` : 'Open trip'}
        </p>
        <p className="mt-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Total trip cost</p>
        <p className="mt-0.5 text-3xl font-extrabold text-primary tabular-nums">
          {formatMinor(summary.total, trip.currency)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground tabular-nums">
          ≈ {formatMinor(avgPerDay, trip.currency)} per day
        </p>
        <p className="text-sm text-muted-foreground tabular-nums">
          Averaged over {numDays} {numDays === 1 ? 'day' : 'days'} · {summary.count}{' '}
          {summary.count === 1 ? 'expense' : 'expenses'}
        </p>
      </section>

      <BudgetOverview trip={trip} expenses={expenses ?? []} isAdmin={isAdmin} isClosed={isClosed} />

      {summary.count === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center text-sm text-muted-foreground">
          No spending recorded yet.
        </div>
      ) : (
        <>
          {/* 2. Per-person spend */}
          <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-bold text-foreground">Per-person spend</h2>
            <div className="space-y-3">
              {summary.perPerson.map((p) => {
                const pct = Math.round((p.consumed / maxConsumed) * 100);
                return (
                  <div key={p.memberId} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold text-foreground">{memberMap.get(p.memberId) ?? 'Member'}</span>
                      <span className="font-bold tabular-nums">{formatMinor(p.consumed, trip.currency)}</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      paid {formatMinor(p.paid, trip.currency)}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Category breakdown */}
          <section id="categories" className="scroll-mt-[var(--trip-scroll-offset)] space-y-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground">Category breakdown</h2>
              <Button variant="ghost" size="sm" onClick={() => setCatTable((v) => !v)}>
                <Table className="h-3.5 w-3.5" />
                {catTable ? 'View chart' : 'View as table'}
              </Button>
            </div>

            {!catTable && (
              <CategoryDonut
                currency={trip.currency}
                data={summary.byCategory.map((c) => ({
                  name: CATEGORY_META[c.category].label,
                  value: c.amountMinor,
                  color: CATEGORY_META[c.category].color,
                }))}
              />
            )}

            <div className="divide-y divide-border">
              {summary.byCategory.map((c) => {
                const meta = CATEGORY_META[c.category];
                return (
                  <div key={c.category} className="flex items-center justify-between py-2 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: meta.color }} />
                      <span className="font-medium text-foreground">{meta.label}</span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-sm text-muted-foreground">{(c.basisPoints / 100).toFixed(1)}%</span>
                      <span className="font-semibold text-foreground">
                        {formatMinor(c.amountMinor, trip.currency)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Day-wise spending */}
          <section id="days" className="scroll-mt-[var(--trip-scroll-offset)] space-y-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground">Day-wise spending</h2>
              <Button variant="ghost" size="sm" onClick={() => setDayTable((v) => !v)}>
                <Table className="h-3.5 w-3.5" />
                {dayTable ? 'View chart' : 'View as table'}
              </Button>
            </div>

            {!dayTable ? (
              <DayBars
                currency={trip.currency}
                data={summary.byDay.map((d) => ({
                  label: d.day < 1 ? 'Pre' : `D${d.day}`,
                  value: d.amountMinor,
                }))}
              />
            ) : (
              <div className="divide-y divide-border">
                {summary.byDay.map((d) => (
                  <div key={d.date} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-foreground">
                      {d.day < 1 ? 'Before trip' : `Day ${d.day}`} · {formatShortDate(d.date)}
                    </span>
                    <span className="font-semibold tabular-nums">{formatMinor(d.amountMinor, trip.currency)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 5. Paid vs consumed */}
          <section id="paid-vs-used" className="scroll-mt-[var(--trip-scroll-offset)] space-y-2 rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-bold text-foreground">Paid vs consumed</h2>
            <p className="text-sm text-muted-foreground">
              Consumed is your share of every expense you were part of.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-sm text-muted-foreground">
                    <th className="py-2 pr-2 font-semibold">Person</th>
                    <th className="py-2 px-2 text-right font-semibold">Paid</th>
                    <th className="py-2 px-2 text-right font-semibold">Consumed</th>
                    <th className="py-2 pl-2 text-right font-semibold">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {summary.perPerson.map((p) => (
                    <tr key={p.memberId}>
                      <td className="py-2 pr-2 font-medium">{memberMap.get(p.memberId) ?? 'Member'}</td>
                      <td className="py-2 px-2 text-right">{formatMinor(p.paid, trip.currency)}</td>
                      <td className="py-2 px-2 text-right">{formatMinor(p.consumed, trip.currency)}</td>
                      <td
                        className={`py-2 pl-2 text-right font-bold ${
                          p.net > 0 ? 'text-positive' : p.net < 0 ? 'text-negative' : 'text-muted-foreground'
                        }`}
                      >
                        {formatMinor(p.net, trip.currency, { sign: true })}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border font-bold tabular-nums">
                    <td className="py-2 pr-2">Total</td>
                    <td className="py-2 px-2 text-right">{formatMinor(summary.total, trip.currency)}</td>
                    <td className="py-2 px-2 text-right">{formatMinor(summary.total, trip.currency)}</td>
                    <td className="py-2 pl-2 text-right">{formatMinor(0, trip.currency)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* 6. Settlement plan */}
          <section id="settle" className="scroll-mt-[var(--trip-scroll-offset)] space-y-2">
            <h2 className="px-1 text-sm font-bold text-foreground">Settlement plan</h2>
            {summary.transfers.length === 0 ? (
              <div className="rounded-xl border border-border bg-surface p-4 text-center text-sm text-muted-foreground">
                Everyone is settled up.
              </div>
            ) : (
              <div className="space-y-2">
                {summary.transfers.map((t, idx) => (
                  <div
                    key={`${t.from}-${t.to}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span>{memberMap.get(t.from) ?? 'Member'}</span>
                      <ArrowRight className="h-4 w-4 text-muted-foreground" />
                      <span>{memberMap.get(t.to) ?? 'Member'}</span>
                    </div>
                    <span className="text-base font-bold tabular-nums">
                      {formatMinor(t.amountMinor, trip.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* 7. Footer actions */}
      <div className="flex flex-wrap gap-2 pt-2">
        <Button className="flex-1" onClick={handleExportCsv}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
        <Button variant="outline" className="flex-1" onClick={handleCopySummary}>
          <Copy className="h-4 w-4" />
          Copy summary
        </Button>
        {isClosed && isAdmin && (
          <Button variant="secondary" className="flex-1" onClick={() => setReopenConfirm(true)}>
            <LockOpen className="h-4 w-4" />
            Reopen trip
          </Button>
        )}
      </div>

      <Dialog open={reopenConfirm} onOpenChange={setReopenConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reopen this trip?</DialogTitle>
            <DialogDescription>
              Members will be able to add and edit expenses, stops, and people again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopenConfirm(false)}>
              Cancel
            </Button>
            <Button onClick={handleReopen} disabled={reopening}>
              Reopen trip
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
