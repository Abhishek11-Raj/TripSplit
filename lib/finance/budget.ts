import type { Category, Minor } from './types';

const CATEGORY_ORDER: Category[] = ['stay', 'food', 'transport', 'activities', 'shopping', 'other'];
export const NEAR_BUDGET_PERCENT = 80;

export type BudgetStatus = 'unbudgeted' | 'ok' | 'near' | 'over';

export interface BudgetExpenseInput {
  category: Category;
  amountMinor: Minor;
  /** Soft-deleted expenses are ignored if a caller passes them in. */
  deletedAt?: string | null;
}

export interface BudgetAmountInput {
  category: Category;
  amountMinor: Minor;
}

export interface CategoryBudget {
  category: Category;
  actualMinor: Minor;
  budgetMinor: Minor | null;
  remainingMinor: Minor | null;
  overBudgetMinor: Minor;
  /** Whole-percent display value. Null when a zero budget has spending. */
  percentUsed: number | null;
  status: BudgetStatus;
}

/**
 * Pure budget-versus-actual rows for every category that has spend or a budget.
 * Set `includeEmptyCategories` to let admins set a first budget before spending.
 */
export function buildBudgetOverview(
  expenses: readonly BudgetExpenseInput[],
  budgets: readonly BudgetAmountInput[],
  includeEmptyCategories = false
): CategoryBudget[] {
  const actualByCategory = new Map<Category, Minor>();
  for (const e of expenses) {
    if (e.deletedAt) continue;
    actualByCategory.set(e.category, (actualByCategory.get(e.category) ?? 0) + e.amountMinor);
  }

  const budgetByCategory = new Map<Category, Minor>();
  for (const b of budgets) budgetByCategory.set(b.category, b.amountMinor);

  const categories = includeEmptyCategories
    ? CATEGORY_ORDER
    : CATEGORY_ORDER.filter((c) => actualByCategory.has(c) || budgetByCategory.has(c));

  return categories.map((category) => {
    const actualMinor = actualByCategory.get(category) ?? 0;
    const budgetMinor = budgetByCategory.has(category) ? budgetByCategory.get(category)! : null;

    if (budgetMinor === null) {
      return {
        category,
        actualMinor,
        budgetMinor: null,
        remainingMinor: null,
        overBudgetMinor: 0,
        percentUsed: null,
        status: 'unbudgeted' as const,
      };
    }

    const remainingMinor = Math.max(0, budgetMinor - actualMinor);
    const overBudgetMinor = Math.max(0, actualMinor - budgetMinor);
    const percentUsed =
      budgetMinor === 0 ? (actualMinor === 0 ? 0 : null) : Math.round((actualMinor * 100) / budgetMinor);
    const status: BudgetStatus =
      overBudgetMinor > 0 ? 'over' : percentUsed !== null && percentUsed >= NEAR_BUDGET_PERCENT ? 'near' : 'ok';

    return { category, actualMinor, budgetMinor, remainingMinor, overBudgetMinor, percentUsed, status };
  });
}
