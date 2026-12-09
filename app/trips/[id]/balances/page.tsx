'use client';
import { useMemo, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useTripContext } from '@/components/shared/trip-context';
import { useBalances } from '@/lib/hooks/useBalances';
import { useExpenses } from '@/lib/hooks/useExpenses';
import { formatMinor, ledgerFor } from '@/lib/finance';
import { formatShortDate, initials, initialsColor } from '@/lib/format';
import { friendlyError } from '@/lib/api/errors';
import type { MemberRow } from '@/lib/hooks/useMembers';

function NetBar({ net, max }: { net: number; max: number }) {
  const pct = max === 0 ? 0 : Math.round((Math.abs(net) / max) * 100);
  return (
    <div
      className="relative h-2 w-full rounded-full bg-muted"
      role="img"
      aria-label={net === 0 ? 'Settled' : net > 0 ? 'Is owed money' : 'Owes money'}
    >
      <div className="absolute left-1/2 top-0 h-2 w-px bg-border" />
      {net !== 0 && (
        <div
          className={`absolute top-0 h-2 rounded-full ${net > 0 ? 'left-1/2 bg-positive' : 'right-1/2 bg-negative'}`}
          style={{ width: `${pct / 2}%` }}
        />
      )}
    </div>
  );
}

export default function BalancesPage() {
  const { trip, members, me, isClosed } = useTripContext();
  const { data, isLoading, isError, error, refetch } = useBalances(trip.id);
  const { data: rawExpenses } = useExpenses(trip.id);
  const [ledgerMember, setLedgerMember] = useState<MemberRow | null>(null);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const expenseMap = useMemo(() => new Map((rawExpenses ?? []).map((e) => [e.id, e])), [rawExpenses]);

  const sortedPeople = useMemo(() => {
    if (!data) return [];
    return [...members]
      .map((m) => ({ member: m, bal: data.balances[m.id] ?? { paid: 0, consumed: 0, net: 0 } }))
      .sort((a, b) => b.bal.net - a.bal.net || a.member.display_name.localeCompare(b.member.display_name));
  }, [members, data]);

  const maxAbsNet = useMemo(() => {
    if (!sortedPeople.length) return 0;
    return Math.max(...sortedPeople.map((p) => Math.abs(p.bal.net)), 0);
  }, [sortedPeople]);

  const ledgerLines = useMemo(() => {
    if (!ledgerMember || !data) return [];
    return ledgerFor(ledgerMember.id, data.lite);
  }, [ledgerMember, data]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-xl border border-border bg-surface p-6 text-center space-y-3">
        <p className="text-sm text-foreground">{friendlyError(error)}</p>
        <Button variant="outline" size="sm" onClick={refetch}>
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  }

  if (!data || data.lite.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center text-sm text-muted-foreground">
        Add an expense to see who owes whom.
      </div>
    );
  }

  const myBal = me ? data.balances[me.id] ?? { paid: 0, consumed: 0, net: 0 } : null;

  return (
    <div className="space-y-6">
      {/* Headline card */}
      {myBal && (
        <section className="rounded-xl border border-border bg-surface p-5 shadow-xs">
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Your balance</p>
          {myBal.net > 0 ? (
            <p className="mt-1 text-2xl font-extrabold text-positive tabular-nums">
              You are owed {formatMinor(myBal.net, trip.currency)}
            </p>
          ) : myBal.net < 0 ? (
            <p className="mt-1 text-2xl font-extrabold text-negative tabular-nums">
              You owe {formatMinor(Math.abs(myBal.net), trip.currency)}
            </p>
          ) : (
            <p className="mt-1 text-2xl font-extrabold text-foreground">You&apos;re settled up</p>
          )}
          <p className="mt-1 text-sm text-muted-foreground tabular-nums">
            Trip total so far {formatMinor(data.total, trip.currency)}
          </p>
        </section>
      )}

      {/* People balances */}
      <section className="space-y-2">
        <h2 className="px-1 text-sm font-bold text-foreground">Everyone&apos;s balance</h2>
        <div className="divide-y divide-border rounded-xl border border-border bg-surface">
          {sortedPeople.map(({ member, bal }) => (
            <button
              key={member.id}
              type="button"
              onClick={() => setLedgerMember(member)}
              className="flex w-full flex-col gap-2 p-3.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset cursor-pointer"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${initialsColor(
                      member.display_name
                    )}`}
                  >
                    {initials(member.display_name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {member.display_name}
                      {me?.id === member.id ? ' (You)' : ''}
                    </p>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      paid {formatMinor(bal.paid, trip.currency)} · share {formatMinor(bal.consumed, trip.currency)}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 text-sm font-bold tabular-nums ${
                    bal.net > 0 ? 'text-positive' : bal.net < 0 ? 'text-negative' : 'text-muted-foreground'
                  }`}
                >
                  {bal.net === 0 ? 'Settled' : formatMinor(bal.net, trip.currency, { sign: true })}
                </span>
              </div>
              <NetBar net={bal.net} max={maxAbsNet} />
            </button>
          ))}
        </div>
      </section>

      {/* Settle up now */}
      <section className="space-y-2">
        <h2 className="px-1 text-sm font-bold text-foreground">
          {isClosed ? 'Final settlement' : 'Settlement preview'}
        </h2>
        {data.transfers.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-4 text-center text-sm text-muted-foreground">
            Everyone is settled up.
          </div>
        ) : (
          <div className="space-y-2">
            {data.transfers.map((t, idx) => {
              const fromName = memberMap.get(t.from)?.display_name ?? 'Member';
              const toName = memberMap.get(t.to)?.display_name ?? 'Member';
              const involvesMe = me && (t.from === me.id || t.to === me.id);
              const label =
                me?.id === t.from
                  ? `You pay ${toName}`
                  : me?.id === t.to
                  ? `${fromName} pays you`
                  : null;

              return (
                <div
                  key={`${t.from}-${t.to}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                    {involvesMe && <Badge variant="secondary">For you</Badge>}
                    {label ? (
                      <span>{label}</span>
                    ) : (
                      <>
                        <span>{fromName}</span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span>{toName}</span>
                      </>
                    )}
                  </div>
                  <span className="shrink-0 text-base font-bold text-foreground tabular-nums">
                    {formatMinor(t.amountMinor, trip.currency)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        {!isClosed && (
          <p className="px-1 text-sm text-muted-foreground">
            This is an informational preview. Final amounts are fixed when the admin closes the trip.
          </p>
        )}
      </section>

      {/* Ledger drill-down sheet */}
      <Sheet open={Boolean(ledgerMember)} onOpenChange={(o) => !o && setLedgerMember(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{ledgerMember?.display_name}&apos;s ledger</SheetTitle>
            <SheetDescription>Every expense affecting {ledgerMember?.display_name}&apos;s balance.</SheetDescription>
          </SheetHeader>
          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            {ledgerLines.length === 0 ? (
              <p className="p-4 text-center text-sm text-muted-foreground">No expenses yet.</p>
            ) : (
              ledgerLines.map((l) => {
                const row = expenseMap.get(l.id);
                return (
                  <div key={l.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{row?.title ?? 'Expense'}</p>
                      <p className="text-sm text-muted-foreground tabular-nums">
                        {row ? formatShortDate(row.expense_date) + ' · ' : ''}
                        paid {formatMinor(l.paid, trip.currency)} · share {formatMinor(l.share, trip.currency)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-bold tabular-nums ${
                        l.net > 0 ? 'text-positive' : l.net < 0 ? 'text-negative' : 'text-muted-foreground'
                      }`}
                    >
                      {formatMinor(l.net, trip.currency, { sign: true })}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
