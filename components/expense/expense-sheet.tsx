'use client';
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ChevronDown, ChevronUp, Loader2, Lock, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { deriveForm, reconcileSelection, type FormState } from './form-logic';
import { CATEGORIES, CATEGORY_META } from '@/lib/categories';
import {
  dayNumber,
  decimalsOf,
  eligibleIds,
  formatMinor,
  parseQuickExpense,
  splitEqual,
  tripDate,
  type Category,
  type MemberLite,
} from '@/lib/finance';
import { supabase } from '@/lib/supabase/client';
import { useCreateExpense, useUpdateExpense } from '@/lib/hooks/useExpenses';
import { fetchExpenses, type ExpenseRow } from '@/lib/api/expenses';
import { friendlyError } from '@/lib/api/errors';
import { qk } from '@/lib/api/keys';
import { formatDayHeader, todayInTz } from '@/lib/format';
import type { MemberRow } from '@/lib/hooks/useMembers';
import type { TripRow } from '@/lib/hooks/useTrip';

interface ExpenseSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: TripRow;
  members: MemberRow[];
  me?: MemberRow;
  isAdmin: boolean;
  editing?: ExpenseRow | null;
  onReviewLatest?: (latest: ExpenseRow) => void;
}

function minorToInputText(minor: number, currency: string): string {
  const d = decimalsOf(currency);
  if (d === 0) return String(minor);
  const whole = Math.trunc(minor / 10 ** d);
  const frac = String(minor % 10 ** d).padStart(d, '0');
  return frac === '00' ? String(whole) : `${whole}.${frac}`;
}

function buildInitialState(
  trip: TripRow,
  members: MemberRow[],
  me?: MemberRow,
  editing?: ExpenseRow | null
): { form: FormState; draftId: string } {
  const tripLite = { startDate: trip.start_date, timezone: trip.timezone, currency: trip.currency };
  const memberLites: MemberLite[] = members.map((m) => ({
    id: m.id,
    joinedAt: m.joined_at,
    leftAt: m.left_at,
  }));

  if (editing) {
    const exactText: Record<string, string> = {};
    for (const s of editing.splits) {
      exactText[s.member_id] = minorToInputText(s.amount_minor, trip.currency);
    }
    return {
      draftId: editing.id,
      form: {
        amountText: minorToInputText(editing.amount_minor, trip.currency),
        title: editing.title,
        category: editing.category,
        date: editing.expense_date,
        paidBy: editing.paid_by,
        splitType: editing.split_type,
        selected: editing.splits.map((s) => s.member_id),
        overrides: editing.splits.filter((s) => s.override).map((s) => s.member_id),
        exactText,
        isFixed: editing.is_fixed,
        notes: editing.notes ?? '',
      },
    };
  }

  let lastCat: Category = 'food';
  try {
    const saved = localStorage.getItem('tripsplit:lastCategory') as Category | null;
    if (saved && CATEGORIES.includes(saved)) lastCat = saved;
  } catch {
    // ignore
  }

  const today = todayInTz(trip.timezone);
  const defaultDate = today >= trip.start_date && today <= trip.end_date ? today : trip.end_date;
  const elig = eligibleIds(memberLites, defaultDate, tripLite);

  return {
    draftId: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2),
    form: {
      amountText: '',
      title: '',
      category: lastCat,
      date: defaultDate,
      paidBy: me?.id ?? members[0]?.id ?? '',
      splitType: 'equal',
      selected: elig,
      overrides: [],
      exactText: {},
      isFixed: false,
      notes: '',
    },
  };
}

export function ExpenseSheet({
  open,
  onOpenChange,
  trip,
  members,
  me,
  isAdmin,
  editing,
  onReviewLatest,
}: ExpenseSheetProps) {
  const qc = useQueryClient();
  const createMut = useCreateExpense(trip.id);
  const updateMut = useUpdateExpense(trip.id);

  const initial = useMemo(() => buildInitialState(trip, members, me, editing), [trip, members, me, editing]);
  const [form, setForm] = useState<FormState>(initial.form);
  const [draftId, setDraftId] = useState<string>(initial.draftId);
  const [showMore, setShowMore] = useState(Boolean(editing?.is_fixed || editing?.notes));
  const [overrideTarget, setOverrideTarget] = useState<MemberRow | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);
  const [quickSource, setQuickSource] = useState<'local' | 'ai' | null>(null);

  // Reset form when sheet opens or editing target changes
  const [prevKey, setPrevKey] = useState<string>('');
  const currentKey = `${open}-${editing?.id ?? 'new'}-${editing?.version ?? 0}`;
  if (open && currentKey !== prevKey) {
    setPrevKey(currentKey);
    const next = buildInitialState(trip, members, me, editing);
    setForm(next.form);
    setDraftId(next.draftId);
    setShowMore(Boolean(editing?.is_fixed || editing?.notes));
    setQuickText('');
    setQuickNotice(null);
    setQuickSource(null);
  }

  const tripLite = useMemo(
    () => ({ startDate: trip.start_date, timezone: trip.timezone, currency: trip.currency }),
    [trip]
  );
  const memberLites: MemberLite[] = useMemo(
    () => members.map((m) => ({ id: m.id, joinedAt: m.joined_at, leftAt: m.left_at })),
    [members]
  );
  const ctx = useMemo(() => ({ members: memberLites, trip: tripLite, isAdmin, draftId }), [memberLites, tripLite, isAdmin, draftId]);
  const derived = useMemo(() => deriveForm(form, ctx), [form, ctx]);

  const isDirty = Boolean(
    editing
      ? form.amountText !== initial.form.amountText ||
          form.title !== initial.form.title ||
          form.date !== initial.form.date ||
          form.paidBy !== initial.form.paidBy ||
          form.splitType !== initial.form.splitType ||
          form.notes !== initial.form.notes
      : form.amountText.trim() !== '' || form.title.trim() !== '' || form.notes.trim() !== ''
  );

  function handleDateChange(newDate: string) {
    if (!newDate) return;
    const { selected, removed } = reconcileSelection(form, newDate, ctx);
    setForm((f) => ({ ...f, date: newDate, selected }));
    if (removed.length > 0) {
      const names = removed
        .map((id) => members.find((m) => m.id === id)?.display_name)
        .filter(Boolean)
        .join(', ');
      toast(`${names} ${removed.length === 1 ? 'was' : 'were'} not part of the trip on ${formatDayHeader(newDate)}, so removed from this split.`);
    }
  }

  function handleToggleMember(m: MemberRow) {
    const elig = derived.eligible.has(m.id);
    if (!elig) {
      const reason =
        tripDate(m.joined_at, trip.timezone) > (form.date > trip.start_date ? form.date : trip.start_date)
          ? `Joined ${formatDayHeader(tripDate(m.joined_at, trip.timezone))}`
          : `Left ${m.left_at ? formatDayHeader(tripDate(m.left_at, trip.timezone)) : ''}`;

      if (!isAdmin) {
        toast(`${m.display_name} cannot be included (${reason})`);
        return;
      }
      if (form.overrides.includes(m.id)) {
        setForm((f) => ({
          ...f,
          overrides: f.overrides.filter((id) => id !== m.id),
          selected: f.selected.filter((id) => id !== m.id),
        }));
      } else {
        setOverrideTarget(m);
      }
      return;
    }

    setForm((f) => {
      const has = f.selected.includes(m.id);
      return {
        ...f,
        selected: has ? f.selected.filter((id) => id !== m.id) : [...f.selected, m.id],
      };
    });
  }

  function confirmOverride() {
    if (!overrideTarget) return;
    setForm((f) => ({
      ...f,
      overrides: [...new Set([...f.overrides, overrideTarget.id])],
      selected: [...new Set([...f.selected, overrideTarget.id])],
    }));
    setOverrideTarget(null);
  }

  function handleShareRestEqually() {
    if (!derived.amount || derived.people.length === 0) return;
    const emptyIds = derived.people.filter((id) => !(form.exactText[id] ?? '').trim());
    const targetIds = emptyIds.length > 0 ? emptyIds : derived.people;
    const alreadyAssigned = emptyIds.length > 0
      ? derived.people
          .filter((id) => !emptyIds.includes(id))
          .reduce((s, id) => s + (derived.shares[id] ?? 0), 0)
      : 0;
    const rem = derived.amount - alreadyAssigned;
    if (rem <= 0) return;
    const split = splitEqual(rem, targetIds, draftId);
    setForm((f) => {
      const next = { ...f.exactText };
      for (const id of targetIds) next[id] = minorToInputText(split[id], trip.currency);
      return { ...f, exactText: next };
    });
  }

  interface QuickDraft {
    amountText: string | null;
    payerId: string | null;
    title: string | null;
    category: Category | null;
    everyone: boolean;
    participantIds: string[];
  }

  function applyQuickDraft(d: QuickDraft) {
    setForm((f) => {
      const next = { ...f };
      if (d.amountText) next.amountText = d.amountText;
      if (d.title) next.title = d.title;
      if (d.category) next.category = d.category;
      if (d.payerId) next.paidBy = d.payerId;
      if (d.everyone) {
        next.selected = [...derived.eligible];
      } else if (d.participantIds.length > 0) {
        next.selected = d.participantIds.filter((id) => derived.eligible.has(id));
      }
      return next;
    });
  }

  async function handleQuickParse() {
    const text = quickText.trim();
    if (!text || quickBusy) return;
    setQuickBusy(true);
    try {
      const local = parseQuickExpense(
        text,
        members.map((m) => ({ id: m.id, name: m.display_name })),
        me?.id ?? null
      );
      let draft: QuickDraft = {
        amountText: local.amountText,
        payerId: local.payerId,
        title: local.title || null,
        category: local.category,
        everyone: local.everyone,
        participantIds: local.participantIds,
      };
      let source: 'local' | 'ai' = 'local';
      let unmatched = local.unmatchedNames;
      let ambiguous = local.ambiguousNames;

      if (local.confidence === 'low' && process.env.NEXT_PUBLIC_AI_ENABLED === '1' && me) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData.session?.access_token;
          if (token) {
            const res = await fetch('/api/ai/expense-draft', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ text: text.slice(0, 300), tripId: trip.id }),
            });
            if (res.ok) {
              const json = (await res.json()) as {
                source?: string;
                draft?: QuickDraft;
                unmatchedNames?: string[];
                ambiguousNames?: string[];
              };
              if (json.draft) {
                draft = { ...draft, ...json.draft };
                source = json.source === 'ai' ? 'ai' : 'local';
                unmatched = json.unmatchedNames ?? unmatched;
                ambiguous = json.ambiguousNames ?? ambiguous;
              }
            } else if (res.status !== 501) {
              toast('AI draft is unavailable — filled what could be parsed locally.');
            }
          }
        } catch {
          toast('AI draft is unavailable — filled what could be parsed locally.');
        }
      }

      applyQuickDraft(draft);
      setQuickSource(source);
      const notes: string[] = [];
      if (unmatched.length > 0) notes.push(`Could not match: ${unmatched.join(', ')} — pick manually.`);
      if (ambiguous.length > 0) notes.push(`Ambiguous name (pick manually): ${ambiguous.join(', ')}`);
      setQuickNotice(notes.length ? notes.join(' ') : null);
      if (!draft.amountText && !draft.payerId && !draft.title) {
        toast('Could not fill much from that — add the amount and who paid.');
      }
    } finally {
      setQuickBusy(false);
    }
  }

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!derived.valid || !derived.amount) return;

    const title = form.title.trim() || CATEGORY_META[form.category].label;
    try {
      localStorage.setItem('tripsplit:lastCategory', form.category);
    } catch {
      // ignore
    }

    const payload = {
      id: draftId,
      tripId: trip.id,
      title,
      amountMinor: derived.amount,
      category: form.category,
      date: form.date,
      paidBy: form.paidBy,
      splitType: form.splitType,
      isFixed: form.isFixed,
      notes: form.notes.trim() || undefined,
      shares: derived.shares,
      overrides: form.overrides,
      expectedVersion: editing?.version,
    };

    if (editing) {
      try {
        await updateMut.mutateAsync(payload);
        onOpenChange(false);
        toast.success('Expense updated');
      } catch (err) {
        if ((err as { message?: string })?.message?.includes('VERSION_CONFLICT')) {
          setConflictOpen(true);
        } else {
          toast.error(friendlyError(err));
        }
      }
    } else {
      createMut.mutate(payload);
      onOpenChange(false);
    }
  }

  async function handleReviewLatest() {
    setConflictOpen(false);
    const latestList = await fetchExpenses(trip.id);
    qc.setQueryData(qk.expenses(trip.id), latestList);
    const latest = latestList.find((x) => x.id === editing?.id);
    if (latest && onReviewLatest) {
      onReviewLatest(latest);
    } else {
      onOpenChange(false);
      toast('This expense was deleted by someone else.');
    }
  }

  const dNum = dayNumber(form.date, trip.start_date);
  const dayLabel = dNum < 1 ? 'Before the trip' : `Day ${dNum}`;
  const perPersonApprox =
    derived.amount && derived.people.length > 0 && form.splitType === 'equal'
      ? formatMinor(Math.round(derived.amount / derived.people.length), trip.currency)
      : null;

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next && isDirty) {
            setDiscardOpen(true);
            return;
          }
          onOpenChange(next);
        }}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{editing ? 'Edit expense' : 'Add expense'}</SheetTitle>
          </SheetHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {!editing && (
              <div className="space-y-2 rounded-xl border border-dashed border-border bg-surface p-3">
                <Label htmlFor="exp-quick" className="text-sm font-semibold">
                  Quick draft
                </Label>
                <Input
                  id="exp-quick"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleQuickParse();
                    }
                  }}
                  placeholder="Riya paid 2400 for dinner, split between all three."
                  maxLength={300}
                  autoComplete="off"
                />
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">
                    {quickSource === 'ai'
                      ? 'AI-generated draft — review before saving.'
                      : quickSource === 'local'
                        ? 'Parsed draft — review before saving.'
                        : 'Describe it, then Parse. You review before saving.'}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleQuickParse()}
                    disabled={quickBusy || !quickText.trim()}
                  >
                    {quickBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {quickBusy ? 'Parsing…' : 'Parse'}
                  </Button>
                </div>
                {quickNotice && <p className="text-sm text-muted-foreground">{quickNotice}</p>}
              </div>
            )}

            {/* Amount */}
            <div className="rounded-xl bg-background p-3 text-center">
              <Label htmlFor="exp-amount" className="sr-only">
                Amount ({trip.currency})
              </Label>
              <div className="flex items-center justify-center gap-1">
                <span className="text-2xl font-bold text-muted-foreground">{trip.currency}</span>
                <input
                  id="exp-amount"
                  inputMode="decimal"
                  autoFocus
                  value={form.amountText}
                  onChange={(e) => setForm((f) => ({ ...f, amountText: e.target.value }))}
                  placeholder="0"
                  className="w-40 bg-transparent text-center text-3xl font-extrabold text-foreground tabular-nums focus:outline-none"
                />
              </div>
            </div>

            {/* Title */}
            <div>
              <Label htmlFor="exp-title" className="sr-only">
                Description
              </Label>
              <Input
                id="exp-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder={`Description (defaults to ${CATEGORY_META[form.category].label})`}
                maxLength={100}
              />
            </div>

            {/* Category chips */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {CATEGORIES.map((c) => {
                const meta = CATEGORY_META[c];
                const Icon = meta.icon;
                const active = form.category === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, category: c }))}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer ${
                      active ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground hover:bg-muted/80'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {meta.label}
                  </button>
                );
              })}
            </div>

            {/* Paid by */}
            <div className="space-y-1.5">
              <Label className="text-sm text-muted-foreground">Paid by</Label>
              <div className="flex flex-wrap gap-1.5">
                {members.map((m) => {
                  const active = form.paidBy === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, paidBy: m.id }))}
                      className={`min-h-[44px] rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer ${
                        active ? 'bg-primary text-primary-foreground' : 'bg-primary-soft text-primary'
                      }`}
                    >
                      {me?.id === m.id ? `${m.display_name} (You)` : m.display_name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Split among */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-sm text-muted-foreground">Split among</Label>
                <div className="flex gap-2 text-sm font-semibold text-primary">
                  <button
                    type="button"
                    className="min-h-[44px] cursor-pointer px-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    onClick={() => setForm((f) => ({ ...f, selected: [...derived.eligible] }))}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    className="min-h-[44px] cursor-pointer px-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    onClick={() => setForm((f) => ({ ...f, selected: [], overrides: [] }))}
                  >
                    None
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {members.map((m) => {
                  const elig = derived.eligible.has(m.id);
                  const isOverridden = form.overrides.includes(m.id);
                  const isSelected = form.selected.includes(m.id) && (elig || (isAdmin && isOverridden));

                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleToggleMember(m)}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer ${
                        isSelected
                          ? 'bg-primary text-primary-foreground'
                          : !elig
                          ? 'border border-border bg-muted/60 text-muted-foreground'
                          : 'border border-border bg-surface text-foreground'
                      }`}
                    >
                      {!elig && <Lock className="h-3 w-3" />}
                      <span>{m.display_name}</span>
                      {isOverridden && <span className="text-sm opacity-80">(admin)</span>}
                    </button>
                  );
                })}
              </div>

              {perPersonApprox && (
                <p className="text-sm text-muted-foreground">
                  {derived.people.length} {derived.people.length === 1 ? 'person' : 'people'} · ≈ {perPersonApprox} each
                </p>
              )}
            </div>

            {/* Date */}
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="exp-date" className="text-sm text-muted-foreground shrink-0">
                {form.isFixed ? 'Applies to' : 'Date'} · {dayLabel}
              </Label>
              <Input
                id="exp-date"
                type="date"
                value={form.date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-auto min-h-[44px] text-sm"
              />
            </div>

            {/* Split type */}
            <Tabs
              value={form.splitType}
              onValueChange={(v) => setForm((f) => ({ ...f, splitType: v as 'equal' | 'exact' }))}
            >
              <TabsList className="w-full">
                <TabsTrigger value="equal">Equal</TabsTrigger>
                <TabsTrigger value="exact">Exact</TabsTrigger>
              </TabsList>
            </Tabs>

            {form.splitType === 'exact' && derived.people.length > 0 && (
              <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-muted-foreground">Exact shares</span>
                  <button
                    type="button"
                    onClick={handleShareRestEqually}
                    className="min-h-[44px] text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                  >
                    Share the rest equally
                  </button>
                </div>
                {derived.people.map((id) => {
                  const m = members.find((x) => x.id === id);
                  return (
                    <div key={id} className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{m?.display_name}</span>
                      <Input
                        inputMode="decimal"
                        value={form.exactText[id] ?? ''}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, exactText: { ...f.exactText, [id]: e.target.value } }))
                        }
                        placeholder="0"
                        className="w-28 min-h-[44px] text-right text-sm tabular-nums"
                      />
                    </div>
                  );
                })}
                {derived.amount && derived.remaining !== 0 && (
                  <p
                    className={`flex items-center gap-1 text-sm font-medium ${
                      derived.remaining < 0 ? 'text-negative' : 'text-muted-foreground'
                    }`}
                  >
                    {derived.remaining < 0 && <AlertCircle className="h-3.5 w-3.5" />}
                    {derived.remaining > 0
                      ? `${formatMinor(derived.remaining, trip.currency)} left to assign`
                      : `${formatMinor(Math.abs(derived.remaining), trip.currency)} over the total`}
                  </p>
                )}
              </div>
            )}

            {/* More */}
            <div>
              <button
                type="button"
                onClick={() => setShowMore((s) => !s)}
                className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
              >
                {showMore ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                More options
              </button>
              {showMore && (
                <div className="mt-3 space-y-3 rounded-xl border border-border bg-background p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="exp-fixed" className="text-sm">
                      Pre-booked or fixed cost (hotel, tickets, rental)
                    </Label>
                    <Switch
                      id="exp-fixed"
                      checked={form.isFixed}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, isFixed: v }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="exp-notes" className="text-sm text-muted-foreground">
                      Notes
                    </Label>
                    <Input
                      id="exp-notes"
                      value={form.notes}
                      onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                      placeholder="Optional note…"
                      maxLength={1000}
                    />
                  </div>
                </div>
              )}
            </div>

            {!derived.valid && derived.message && (
              <p className="text-center text-sm font-medium text-negative">{derived.message}</p>
            )}

            <Button type="submit" className="w-full" disabled={!derived.valid || updateMut.isPending}>
              {updateMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing
                ? 'Save changes'
                : derived.amount
                ? `Add ${formatMinor(derived.amount, trip.currency)}`
                : 'Add expense'}
            </Button>
          </form>
        </SheetContent>
      </Sheet>

      {/* Admin Override Confirm */}
      <Dialog open={Boolean(overrideTarget)} onOpenChange={(o) => !o && setOverrideTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Include {overrideTarget?.display_name} anyway?</DialogTitle>
            <DialogDescription>
              {overrideTarget?.display_name} was not part of the trip on {formatDayHeader(form.date)}. Including them
              will mark this split as added by admin.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOverrideTarget(null)}>
              Cancel
            </Button>
            <Button onClick={confirmOverride}>Include</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Discard Confirm */}
      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription>Your edits to this expense will be lost.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiscardOpen(false)}>
              Keep editing
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setDiscardOpen(false);
                onOpenChange(false);
              }}
            >
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Version Conflict */}
      <Dialog open={conflictOpen} onOpenChange={setConflictOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Someone changed this just now</DialogTitle>
            <DialogDescription>
              Review the latest version of this expense before saving your changes.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConflictOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleReviewLatest}>Review latest</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
