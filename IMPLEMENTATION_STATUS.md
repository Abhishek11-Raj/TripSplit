# Implementation Status

**Current Phase:** Phase 7 — Polish, demo seed, README, QA & Verification (Core v1.2 complete locally).

## Completed Phases

- [x] **Phase 0:** Next.js 16 + TypeScript (strict, ES2020) + Tailwind CSS + shadcn/ui primitives, Supabase client, `AuthGate` (anonymous auth), Design System tokens in `app/globals.css`, `/api/health`, `.env.example`, `vitest.config.ts`.
- [x] **Phase 1:** Migrations `0001_schema.sql`, `0002_rls.sql`, `0003_rpc_trips.sql`; Home (`/`), New Trip (`/new`), Join (`/j/[code]`), Trip Shell (`/trips/[id]`), People tab, Invite sheet, `tests/rls.test.ts`.
- [x] **Phase 2:** Pure finance engine (`lib/finance/*`) + unit/property/golden tests, Migration `0004_rpc_expenses.sql`, `tests/expenses.rpc.test.ts`, `form-logic.ts` + tests, Expenses tab + `ExpenseSheet` + `ExpenseDetailSheet`.
- [x] **Phase 3:** `useBalances` selector, `ledgerFor` pure helper, Balances tab (headline card, `NetBar`, settlement preview, ledger drill-down), `tests/balances.crosscheck.test.ts`.
- [x] **Phase 4:** Migration `0005_route.sql`, pure route logic (`lib/route/*`) + property/unit tests, Route tab (`@dnd-kit` drag reorder, insert-in-middle, `ModeSheet`, `StopSheet` with `VERSION_CONFLICT` rebase, soft delete with Undo).
- [x] **Phase 5:** Migration `0006_close.sql`, pure `buildSummary` (`lib/finance/summary.ts`) + tests, Summary tab (`CategoryDonut` & `DayBars` dynamically imported + table toggles), Close/Reopen trip flow, read-only enforcement.
- [x] **Phase 6:** `useTripRealtime` (cache patching + debounced expense refetch + presence + 8s polling fallback), offline banner, Activity feed sheet, `tests/concurrency.test.ts`.
- [x] **Phase 7:** Migration `0007_seed.sql`, Try demo trip & Reset demo wiring, `README.md`, `.github/workflows/keepalive.yml`, `.github/workflows/ci.yml`.
- [x] **Extra E7 (CSV export):** Summary **Export CSV** action with a pure builder that emits one row per active expense, the exact recorded per-member shares, exact minor-unit formatting, RFC 4180 escaping, Unicode support, and a browser Blob download; covered by `tests/export/expenses-csv.test.ts`.
- [x] **Extra E5 (budgets and pace):** Migration `0009_budgets.sql` (RLS read for trip members, admin-only `set_budget`), pure `buildBudgetOverview` and `buildSpendingPace`, Summary budget-vs-actual card with inline admin editing, Expenses pace line, and `tests/finance/budget.test.ts` plus `tests/budgets.rpc.test.ts`.

## Pending / Manual Configuration Steps

1. **Supabase project:** Create/link a Supabase project, enable **Allow anonymous sign-ins**, and run `npm run db:push` to apply `0001`–`0009` migrations.
2. **Environment variables:** Copy `.env.example` to `.env.local` with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and add the same variables in Vercel.
3. **Integration tests:** Run `npm test` with `.env.local` loaded to execute `rls.test.ts`, `expenses.rpc.test.ts`, `balances.crosscheck.test.ts`, `concurrency.test.ts`, and `budgets.rpc.test.ts` against the live Supabase project.
4. **Deployment:** Push to GitHub, deploy on Vercel, and update `.github/workflows/keepalive.yml` with the production URL.
