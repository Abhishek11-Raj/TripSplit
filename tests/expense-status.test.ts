import { describe, expect, it } from 'vitest';
import { expensePerspective } from '@/lib/expense-status';

const split = (memberId: string, amountMinor: number) => ({ member_id: memberId, amount_minor: amountMinor });

describe('expensePerspective', () => {
  it('shows how much the payer gets back when others share the cost', () => {
    expect(
      expensePerspective({
        amountMinor: 240000,
        paidBy: 'aman',
        myMemberId: 'aman',
        splits: [split('aman', 80000), split('riya', 80000), split('neha', 80000)],
      })
    ).toEqual({ kind: 'paid', getBackMinor: 160000 });
  });

  it('marks a solo expense when the payer is the only participant', () => {
    expect(
      expensePerspective({
        amountMinor: 50000,
        paidBy: 'aman',
        myMemberId: 'aman',
        splits: [split('aman', 50000)],
      })
    ).toEqual({ kind: 'your-expense' });
  });

  it('treats a payer with no split row as being owed the full amount', () => {
    expect(
      expensePerspective({
        amountMinor: 50000,
        paidBy: 'aman',
        myMemberId: 'aman',
        splits: [],
      })
    ).toEqual({ kind: 'paid', getBackMinor: 50000 });
  });

  it('shows what the current member owes when someone else paid', () => {
    expect(
      expensePerspective({
        amountMinor: 120000,
        paidBy: 'riya',
        myMemberId: 'aman',
        splits: [split('riya', 60000), split('aman', 60000)],
      })
    ).toEqual({ kind: 'owe', shareMinor: 60000 });
  });

  it('marks an expense as not included when the member has no split row', () => {
    expect(
      expensePerspective({
        amountMinor: 120000,
        paidBy: 'riya',
        myMemberId: 'aman',
        splits: [split('riya', 120000)],
      })
    ).toEqual({ kind: 'not-included' });
  });

  it('uses a zero-value recorded share as participation', () => {
    expect(
      expensePerspective({
        amountMinor: 120000,
        paidBy: 'riya',
        myMemberId: 'aman',
        splits: [split('riya', 120000), split('aman', 0)],
      })
    ).toEqual({ kind: 'owe', shareMinor: 0 });
  });

  it('falls back to not included without a signed-in member', () => {
    expect(
      expensePerspective({
        amountMinor: 120000,
        paidBy: 'riya',
        myMemberId: undefined,
        splits: [split('aman', 120000)],
      })
    ).toEqual({ kind: 'not-included' });
  });
});
