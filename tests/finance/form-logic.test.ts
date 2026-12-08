import { describe, it, expect } from 'vitest';
import { deriveForm, reconcileSelection, type FormState, type Ctx } from '@/components/expense/form-logic';

const ctx: Ctx = {
  trip: { startDate: '2026-12-01', timezone: 'Asia/Kolkata', currency: 'INR' },
  isAdmin: true,
  draftId: 'test-draft-1',
  members: [
    { id: 'aman', joinedAt: '2026-12-01T09:00:00+05:30', leftAt: null },
    { id: 'riya', joinedAt: '2026-12-01T09:00:00+05:30', leftAt: null },
    { id: 'neha', joinedAt: '2026-12-04T08:00:00+05:30', leftAt: null },
  ],
};

const baseForm: FormState = {
  amountText: '2400',
  title: 'Dinner',
  category: 'food',
  date: '2026-12-02',
  paidBy: 'riya',
  splitType: 'equal',
  selected: ['aman', 'riya'],
  overrides: [],
  exactText: {},
  isFixed: false,
  notes: '',
};

describe('expense form logic', () => {
  it('reconciles selection when date moves forward to include Neha', () => {
    const res = reconcileSelection(baseForm, '2026-12-04', ctx);
    expect(res.selected).toEqual(['aman', 'riya', 'neha']);
    expect(res.removed).toEqual([]);
  });

  it('reconciles selection when date moves backward to exclude Neha', () => {
    const day4Form: FormState = { ...baseForm, date: '2026-12-04', selected: ['aman', 'riya', 'neha'] };
    const res = reconcileSelection(day4Form, '2026-12-02', ctx);
    expect(res.selected).toEqual(['aman', 'riya']);
    expect(res.removed).toEqual(['neha']);
  });

  it('disables exact split when remaining is non-zero', () => {
    const f: FormState = {
      ...baseForm,
      splitType: 'exact',
      exactText: { aman: '1000', riya: '1000' },
    };
    const d = deriveForm(f, ctx);
    expect(d.valid).toBe(false);
    expect(d.remaining).toBe(40000);
    expect(d.message).toBe('left to assign');
  });
});
