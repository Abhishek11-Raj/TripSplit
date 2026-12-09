'use client';
import { useMemo, useState } from 'react';
import { ArrowRight, Copy, MessageCircle, RefreshCw, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useTripContext } from '@/components/shared/trip-context';
import { useBalances } from '@/lib/hooks/useBalances';
import { useExpenses } from '@/lib/hooks/useExpenses';
import { useDeletePayment, useRecordPayment } from '@/lib/hooks/usePayments';
import { formatMinor, ledgerFor, type Transfer } from '@/lib/finance';
import { formatShortDate, initials, initialsColor } from '@/lib/format';
import { friendlyError } from '@/lib/api/errors';
import type { PaymentRow } from '@/lib/api/payments';
import { isValidUpiId, settlementText, upiLink, whatsappUrl } from '@/lib/share';
import type { MemberRow } from '@/lib/hooks/useMembers';

function minorToInput(minor: number): string {
  const rupees = Math.trunc(minor / 100);
  const paise = String(Math.abs(minor % 100)).padStart(2, '0');
  return `${rupees}.${paise}`;
}

/** Parse a rupees-and-paise string into integer minor units. Returns null if invalid. */
function parseAmountToMinor(text: string): number | null {
  const t = text.trim().replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const rupees = Number(m[1]);
  const paise = m[2] ? Number(m[2].padEnd(2, '0')) : 0;
  const total = rupees * 100 + paise;
  return Number.isSafeInteger(total) ? total : null;
}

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
  const { trip, members, me, isAdmin, isClosed } = useTripContext();
  const { data, isLoading, isError, error, refetch } = useBalances(trip.id);
  const { data: rawExpenses } = useExpenses(trip.id);
  const recordMut = useRecordPayment(trip.id);
  const deleteMut = useDeletePayment(trip.id);
  const [ledgerMember, setLedgerMember] = useState<MemberRow | null>(null);

  const [payTarget, setPayTarget] = useState<Transfer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payId, setPayId] = useState('');
  const [payError, setPayError] = useState('');
  const [undoTarget, setUndoTarget] = useState<PaymentRow | null>(null);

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

  function nameOf(id: string): string {
    return memberMap.get(id)?.display_name ?? 'Member';
  }

  function canRecord(t: Transfer): boolean {
    return Boolean(me && (isAdmin || t.from === me.id || t.to === me.id));
  }

  function canUndo(p: PaymentRow): boolean {
    return Boolean(me && (isAdmin || (me.user_id != null && p.created_by === me.user_id)));
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(label);
    } catch {
      toast.error('Could not copy. Copy it manually instead.');
    }
  }

  function openPayment(t: Transfer, mode: 'full' | 'other') {
    setPayTarget(t);
    setPayAmount(mode === 'full' ? minorToInput(t.amountMinor) : '');
    setPayNote('');
    setPayError('');
    setPayId(crypto.randomUUID());
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    const parsed = parseAmountToMinor(payAmount);
    if (parsed == null || parsed <= 0) {
      setPayError('Enter an amount greater than zero.');
      return;
    }
    if (parsed > payTarget.amountMinor) {
      setPayError(`Enter up to ${formatMinor(payTarget.amountMinor, trip.currency)}.`);
      return;
    }
    setPayError('');
    try {
      await recordMut.mutateAsync({
        id: payId || crypto.randomUUID(),
        from: payTarget.from,
        to: payTarget.to,
        amountMinor: parsed,
        note: payNote.trim() || null,
      });
      toast.success('Payment recorded');
      setPayTarget(null);
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  async function handleUndo() {
    if (!undoTarget) return;
    try {
      await deleteMut.mutateAsync(undoTarget.id);
      toast.success('Payment undone');
      setUndoTarget(null);
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  function settlementSummaryText(): string {
    if (!data) return '';
    const lines = data.transfers.map((t) => ({
      from: nameOf(t.from),
      to: nameOf(t.to),
      amount: formatMinor(t.amountMinor, trip.currency),
    }));
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return settlementText(trip.name, lines, `${origin}/trips/${trip.id}/balances`);
  }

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
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${initialsColor(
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
              const receiver = memberMap.get(t.to);
              const receiverUpi =
                receiver?.upi_id && isValidUpiId(receiver.upi_id) ? receiver.upi_id.trim() : null;
              const showUpiPay = Boolean(trip.currency === 'INR' && me?.id === t.from && receiverUpi);
              const amountText = formatMinor(t.amountMinor, trip.currency);

              return (
                <div
                  key={`${t.from}-${t.to}-${idx}`}
                  className="rounded-xl border border-border bg-surface p-3.5"
                >
                  <div className="flex items-center justify-between gap-3">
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
                    <span className="shrink-0 text-base font-bold text-foreground tabular-nums">{amountText}</span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {canRecord(t) && (
                      <>
                        <Button size="sm" onClick={() => openPayment(t, 'full')}>
                          Mark as paid
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => openPayment(t, 'other')}>
                          Other amount
                        </Button>
                      </>
                    )}
                    {showUpiPay && receiverUpi && (
                      <Button asChild size="sm" variant="secondary">
                        <a href={upiLink(receiverUpi, toName, t.amountMinor, `${trip.name} settlement`)}>
                          Pay with UPI
                        </a>
                      </Button>
                    )}
                  </div>

                  {receiverUpi ? (
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                      <span className="tabular-nums">
                        UPI ID: <span className="font-medium text-foreground">{receiverUpi}</span>
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void copyText(receiverUpi, 'UPI ID copied')}
                        aria-label={`Copy ${toName}'s UPI ID`}
                      >
                        <Copy className="h-4 w-4" />
                        Copy UPI ID
                      </Button>
                      {me?.id === t.from && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void copyText(
                              `Pay ${amountText} to ${receiverUpi} (${toName}) for ${trip.name}`,
                              'Payment details copied'
                            )
                          }
                        >
                          <Copy className="h-4 w-4" />
                          Copy payment details
                        </Button>
                      )}
                    </div>
                  ) : me?.id === t.from ? (
                    <p className="mt-2 text-sm text-muted-foreground">Ask {toName} for their UPI ID</p>
                  ) : null}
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
        <div className="flex flex-wrap gap-2 px-1 pt-1">
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.open(whatsappUrl(settlementSummaryText()), '_blank', 'noopener,noreferrer')}
          >
            <MessageCircle className="h-4 w-4" />
            Share on WhatsApp
          </Button>
          <Button variant="outline" size="sm" onClick={() => void copyText(settlementSummaryText(), 'Settlement summary copied')}>
            <Copy className="h-4 w-4" />
            Copy settlement summary
          </Button>
        </div>
      </section>

      {/* Payments made */}
      <section className="space-y-2">
        <h2 className="px-1 text-sm font-bold text-foreground">Payments made</h2>
        {data.payments.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-4 text-center text-sm text-muted-foreground">
            No payments recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            {data.payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {nameOf(p.from_member)} pays {nameOf(p.to_member)}
                  </p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {formatShortDate(p.paid_on)}
                    {p.note ? ` · ${p.note}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-sm font-bold text-foreground tabular-nums">
                    {formatMinor(p.amount_minor, trip.currency)}
                  </span>
                  {canUndo(p) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setUndoTarget(p)}
                      aria-label={`Undo payment from ${nameOf(p.from_member)} to ${nameOf(p.to_member)}`}
                    >
                      <Undo2 className="h-4 w-4" />
                      Undo
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="px-1 text-sm text-muted-foreground">
          Payments are recorded from your confirmation — TripSplit does not verify them with your bank.
        </p>
      </section>

      {/* Mark-as-paid confirmation sheet */}
      <Sheet
        open={Boolean(payTarget)}
        onOpenChange={(o) => {
          if (!o && !recordMut.isPending) setPayTarget(null);
        }}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Mark as paid</SheetTitle>
            <SheetDescription>
              {payTarget
                ? `${nameOf(payTarget.from)} pays ${nameOf(payTarget.to)} ${formatMinor(payTarget.amountMinor, trip.currency)}`
                : ''}
            </SheetDescription>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">
            This records the payment in TripSplit based on your confirmation. It is not bank-verified, and opening a
            UPI app never marks anything as paid on its own. Edit the amount for a partial payment.
          </p>
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pay-amount">Amount paid</Label>
              <Input
                id="pay-amount"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                inputMode="decimal"
                autoComplete="off"
                aria-describedby={payError ? 'pay-amount-error' : undefined}
              />
              {payError && (
                <p id="pay-amount-error" className="text-sm text-negative">
                  {payError}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-note">Note (optional)</Label>
              <Input
                id="pay-note"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Paid via UPI"
                maxLength={200}
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setPayTarget(null)} disabled={recordMut.isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={recordMut.isPending}>
                {recordMut.isPending ? 'Recording…' : 'Record payment'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Undo payment confirmation */}
      <Dialog open={Boolean(undoTarget)} onOpenChange={(o) => !o && setUndoTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Undo this payment?</DialogTitle>
            <DialogDescription>
              {undoTarget
                ? `Remove ${formatMinor(undoTarget.amount_minor, trip.currency)} from ${nameOf(undoTarget.from_member)} to ${nameOf(undoTarget.to_member)}? Balances will show the amount as still owed.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUndoTarget(null)} disabled={deleteMut.isPending}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void handleUndo()} disabled={deleteMut.isPending}>
              {deleteMut.isPending ? 'Undoing…' : 'Undo payment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
