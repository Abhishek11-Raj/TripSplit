export type ExpensePerspective =
  | { kind: 'paid'; getBackMinor: number }
  | { kind: 'your-expense' }
  | { kind: 'owe'; shareMinor: number }
  | { kind: 'not-included' };

export interface ExpensePerspectiveInput {
  amountMinor: number;
  paidBy: string;
  myMemberId: string | null | undefined;
  splits: readonly { member_id: string; amount_minor: number }[];
}

/**
 * Describes an expense from one member's point of view using the recorded payer
 * and split rows only. It never recalculates shares or balances.
 */
export function expensePerspective(input: ExpensePerspectiveInput): ExpensePerspective {
  if (!input.myMemberId) return { kind: 'not-included' };

  const mySplit = input.splits.find((s) => s.member_id === input.myMemberId);

  if (input.paidBy === input.myMemberId) {
    const getBackMinor = input.amountMinor - (mySplit?.amount_minor ?? 0);
    return getBackMinor > 0 ? { kind: 'paid', getBackMinor } : { kind: 'your-expense' };
  }

  if (!mySplit) return { kind: 'not-included' };
  return { kind: 'owe', shareMinor: mySplit.amount_minor };
}
