import type { Balance, ExpenseLite, Minor, Payment } from './types';

const zero = (): Balance => ({ paid: 0, consumed: 0, net: 0 });

/** net = paid - consumed (+ payments already made). Positive means the group owes this person. */
export function computeBalances(
  memberIds: string[],
  expenses: ExpenseLite[],
  payments: Payment[] = []
): Record<string, Balance> {
  const out: Record<string, Balance> = {};
  for (const id of memberIds) out[id] = zero();
  for (const e of expenses) {
    let sum = 0;
    for (const s of e.splits) {
      sum += s.amountMinor;
      (out[s.memberId] ??= zero()).consumed += s.amountMinor;
    }
    if (sum !== e.amountMinor) throw new Error('Expense ' + e.id + ' splits do not add up to its total');
    (out[e.paidBy] ??= zero()).paid += e.amountMinor;
  }
  for (const b of Object.values(out)) b.net = b.paid - b.consumed;
  for (const p of payments) {
    (out[p.from] ??= zero()).net += p.amountMinor;
    (out[p.to] ??= zero()).net -= p.amountMinor;
  }
  return out;
}

export const netOf = (b: Record<string, Balance>): Record<string, Minor> =>
  Object.fromEntries(Object.entries(b).map(([id, v]) => [id, v.net]));

export function ledgerFor(memberId: string, expenses: ExpenseLite[]) {
  return expenses
    .map((e) => {
      const paid = e.paidBy === memberId ? e.amountMinor : 0;
      const share = e.splits.find((s) => s.memberId === memberId)?.amountMinor ?? 0;
      return { id: e.id, paid, share, net: paid - share };
    })
    .filter((l) => l.paid !== 0 || l.share !== 0);
}
