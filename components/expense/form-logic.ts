import { parseAmount, splitEqual, checkExact, eligibleIds } from '@/lib/finance';
import type { Category, MemberLite, TripLite } from '@/lib/finance';

export interface FormState {
  amountText: string;
  title: string;
  category: Category;
  date: string;
  paidBy: string;
  splitType: 'equal' | 'exact';
  selected: string[];
  overrides: string[];
  exactText: Record<string, string>;
  isFixed: boolean;
  notes: string;
}

export interface Ctx {
  members: MemberLite[];
  trip: TripLite;
  isAdmin: boolean;
  draftId: string;
}

export function deriveForm(f: FormState, ctx: Ctx) {
  const amount = parseAmount(f.amountText, ctx.trip.currency);
  const eligible = new Set(eligibleIds(ctx.members, f.date, ctx.trip));
  const people = f.selected.filter((id) => eligible.has(id) || (ctx.isAdmin && f.overrides.includes(id)));
  let shares: Record<string, number> = {};
  let remaining = 0;
  let valid = false;
  let message: string | null = null;

  if (!amount) {
    message = 'Enter an amount';
  } else if (people.length === 0) {
    message = eligible.size === 0 && !ctx.isAdmin ? 'No one was part of the trip on this date' : 'Pick at least one person';
  } else if (f.splitType === 'equal') {
    shares = splitEqual(amount, people, ctx.draftId);
    valid = true;
  } else {
    for (const id of people) {
      shares[id] = parseAmount(f.exactText[id] ?? '', ctx.trip.currency, { allowZero: true }) ?? 0;
    }
    const c = checkExact(amount, shares);
    remaining = c.remaining;
    valid = c.ok;
    if (!c.ok) message = remaining > 0 ? 'left to assign' : 'over the total';
  }

  return { amount, eligible, people, shares, remaining, valid, message };
}

/** When the date changes: drop people who were not in the trip that day, and re-add everyone if the user had selected everyone. */
export function reconcileSelection(f: FormState, newDate: string, ctx: Ctx) {
  const before = new Set(eligibleIds(ctx.members, f.date, ctx.trip));
  const after = new Set(eligibleIds(ctx.members, newDate, ctx.trip));
  const wasEveryone = before.size > 0 && [...before].every((id) => f.selected.includes(id));
  let selected = f.selected.filter((id) => after.has(id) || f.overrides.includes(id));
  if (wasEveryone) selected = [...new Set([...selected, ...after])];
  const removed = f.selected.filter((id) => !selected.includes(id));
  return { selected, removed };
}
