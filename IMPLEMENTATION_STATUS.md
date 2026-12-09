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
- [x] **Extra E1 (payments, UPI and WhatsApp):** Migration `0010_payments.sql` (`payments` table with RLS select-only for trip members, realtime publication, and `record_payment` / `delete_payment` / `set_upi_id` RPCs granted only to `authenticated`; payments recordable and undoable after closure), payment-aware wiring in `useBalances` and Summary via the existing `computeBalances(..., payments)` engine, Balances mark-as-paid / other-amount sheet with partial payments, Payments-made history with soft-delete undo, UPI deep links and copyable details (`lib/share.ts`), WhatsApp and copy-settlement sharing, People-tab **My UPI ID** field, realtime payments invalidation, and `tests/finance/payments.test.ts`, `tests/share.test.ts`, `tests/payments.rpc.test.ts` (golden scenario: after Karan pays Aman ₹2,900 the remaining plan is Riya ₹1,700 and Neha ₹300 to Aman).
- [x] **Extra E4 (AI travel assistant):** Migration `0011_ai_stop_guides.sql` (guide-cache columns on `stops`, no new policies), server-only Gemini client (`lib/ai/gemini.ts`, `x-goog-api-key`, 8s timeout, JSON mode, Zod-bounded output), verified-user hourly limiter (10/hour, per-instance), stop-guide route + cached “Ideas for {stop}” sheet with 5-minute failure cooldown, deterministic quick parser (`lib/finance/quick-parse.ts`) with safe name resolution, Gemini expense-draft fallback that only pre-fills the existing expense form, and `tests/finance/quick-parse.test.ts`, `tests/ai.test.ts`, `tests/ai.rpc.test.ts` (Gemini transport mocked).

## Pending / Manual Configuration Steps

1. **Supabase project:** Create/link a Supabase project, enable **Allow anonymous sign-ins**, and run `npm run db:push` to apply `0001`–`0011` migrations.
2. **Environment variables:** Copy `.env.example` to `.env.local` with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and add the same variables in Vercel. For optional AI features, also set server-only `GEMINI_API_KEY` (Google AI Studio), `GEMINI_MODEL=gemini-3.8-flash`, and `NEXT_PUBLIC_AI_ENABLED=1` (required in Vercel too, since the client flag is inlined at build time).
3. **Integration tests:** Run `npm test` with `.env.local` loaded to execute `rls.test.ts`, `expenses.rpc.test.ts`, `balances.crosscheck.test.ts`, `concurrency.test.ts`, `budgets.rpc.test.ts`, `payments.rpc.test.ts`, and `ai.rpc.test.ts` against the live Supabase project.
4. **Deployment:** Push to GitHub, deploy on Vercel, and update `.github/workflows/keepalive.yml` with the production URL.
