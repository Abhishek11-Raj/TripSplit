'use client';
import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Pencil, RefreshCw, Target, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { CATEGORY_META } from '@/lib/categories';
import { buildBudgetOverview, formatMinor, formatMinorPlain, parseAmount, type Category } from '@/lib/finance';
import { useBudgets, useSetBudget } from '@/lib/hooks/useBudgets';
import { friendlyError } from '@/lib/api/errors';
import type { ExpenseRow } from '@/lib/api/expenses';
import type { TripRow } from '@/lib/hooks/useTrip';

export function BudgetOverview({
  trip,
  expenses,
  isAdmin,
  isClosed,
}: {
  trip: TripRow;
  expenses: ExpenseRow[];
  isAdmin: boolean;
  isClosed: boolean;
}) {
  const { data: budgets, isLoading, isError, error, refetch } = useBudgets(trip.id);
  const setBudget = useSetBudget(trip.id);
  const [editing, setEditing] = useState<Category | null>(null);
  const [draft, setDraft] = useState('');

  const rows = useMemo(
    () =>
      buildBudgetOverview(
        expenses.map((e) => ({
          category: e.category,
          amountMinor: e.amount_minor,
          deletedAt: e.deleted_at,
        })),
        (budgets ?? []).map((b) => ({ category: b.category, amountMinor: b.amount_minor })),
        isAdmin && !isClosed
      ),
    [expenses, budgets, isAdmin, isClosed]
  );

  const canEdit = isAdmin && !isClosed;

  function startEdit(category: Category, budgetMinor: number | null) {
    setEditing(category);
    setDraft(budgetMinor === null ? '' : formatMinorPlain(budgetMinor, trip.currency));
  }

  function cancelEdit() {
    setEditing(null);
    setDraft('');
  }

  function saveEdit(category: Category, label: string) {
    const amountMinor = parseAmount(draft, trip.currency, { allowZero: true });
    if (amountMinor === null) {
      toast.error('Enter a valid budget amount');
      return;
    }
    setBudget.mutate(
      { category, amountMinor },
      {
        onSuccess: () => {
          toast.success(`${label} budget saved`);
          cancelEdit();
        },
        onError: (err) => toast.error(friendlyError(err)),
      }
    );
  }

  return (
    <section id="budgets" className="scroll-mt-[var(--trip-scroll-offset)] space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-foreground">Budget vs actual</h2>
          <p className="text-sm text-muted-foreground">
            {isAdmin ? 'Set a limit per category; actuals update as expenses arrive.' : 'Category limits set by the admin.'}
          </p>
        </div>
        <Target className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      </div>

      {isLoading && (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}

      {isError && !isLoading && (
        <div className="space-y-2 rounded-xl border border-border bg-surface p-4 text-center">
          <p className="text-sm text-foreground">{friendlyError(error)}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" />
            Retry
          </Button>
        </div>
      )}

      {!isLoading && !isError && rows.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
          No spending or budgets yet.
        </p>
      )}

      {!isLoading && !isError && rows.length > 0 && (
        <div className="divide-y divide-border">
          {rows.map((row) => {
            const meta = CATEGORY_META[row.category];
            const Icon = meta.icon;
            const hasBudget = row.budgetMinor !== null;
            const pct = row.percentUsed;
            const barPct = pct === null ? 100 : Math.min(100, pct);
            const barColor =
              row.status === 'over' ? 'bg-negative' : row.status === 'near' ? 'bg-accent' : 'bg-primary';
            const isEditing = editing === row.category;

            return (
              <div key={row.category} className="space-y-2.5 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.bg}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{meta.label}</p>
                      <p className="text-sm text-muted-foreground tabular-nums">
                        {formatMinor(row.actualMinor, trip.currency)}
                        {hasBudget && <> of {formatMinor(row.budgetMinor!, trip.currency)}</>}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <div className="text-right">
                      {row.status === 'over' ? (
                        <p className="inline-flex items-center gap-1 text-sm font-semibold text-negative">
                          <AlertTriangle className="h-4 w-4" />
                          {formatMinor(row.overBudgetMinor, trip.currency)} over
                        </p>
                      ) : hasBudget ? (
                        <>
                          <p className="inline-flex items-center gap-1 text-sm font-semibold text-foreground">
                            {row.status === 'near' && <AlertTriangle className="h-4 w-4 text-accent" />}
                            {pct}% used
                          </p>
                          <p className="text-sm text-muted-foreground tabular-nums">
                            {formatMinor(row.remainingMinor!, trip.currency)} left
                          </p>
                        </>
                      ) : canEdit ? null : (
                        <p className="text-sm text-muted-foreground">No budget</p>
                      )}
                    </div>

                    {canEdit && !isEditing && hasBudget && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${meta.label} budget`}
                        onClick={() => startEdit(row.category, row.budgetMinor)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}

                    {canEdit && !isEditing && !hasBudget && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-primary"
                        aria-label={`Set ${meta.label} budget`}
                        onClick={() => startEdit(row.category, row.budgetMinor)}
                      >
                        Set budget
                      </Button>
                    )}
                  </div>
                </div>

                {hasBudget && (
                  <div
                    className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label={`${meta.label} budget used`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={barPct}
                    aria-valuetext={pct === null ? 'Over a zero budget' : `${pct}%`}
                  >
                    <div className={`h-full rounded-full ${barColor}`} style={{ width: `${barPct}%` }} />
                  </div>
                )}

                {isEditing && canEdit && (
                  <form
                    className="flex flex-wrap items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveEdit(row.category, meta.label);
                    }}
                  >
                    <Input
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      inputMode="decimal"
                      autoFocus
                      aria-label={`${meta.label} budget amount`}
                      placeholder={`Budget for ${meta.label}`}
                      className="min-w-0 flex-1"
                    />
                    <Button type="submit" size="sm" disabled={setBudget.isPending}>
                      <Check className="h-4 w-4" />
                      Save
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={cancelEdit}>
                      <X className="h-4 w-4" />
                      Cancel
                    </Button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}

      {isAdmin && isClosed && (
        <p className="text-sm text-muted-foreground">This trip is closed. Reopen it to edit budgets.</p>
      )}
    </section>
  );
}
