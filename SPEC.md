# TripSplit — Product Decisions & Technical Specification

This document is the fixed contract derived from `TripSplit_Full_Build_Playbook.md`. Do not silently deviate from any decision below.

## 1. Fixed Product Decisions

- **D1. Money is integer minor units.** Columns are `bigint`, client uses safe integers, amounts are parsed and formatted with string and integer math. Floats never touch a money value (only inside `Intl.NumberFormat` for display).
- **D2. Rounding uses largest remainder with a rotating tie-break.** ₹1,000.00 over 3 people gives `33334 / 33333 / 33333` paise. Extra minor units go to people chosen by a deterministic FNV-1a hash of the expense `id`. Database verifies splits sum to total, and for equal splits that spread is at most 1 minor unit.
- **D3. Shares are snapshotted per expense.** Saving an expense writes one `expense_splits` row per person with their exact amount. Later joins, leaves, or settings changes never rewrite history.
- **D4. Eligibility is a rule applied at entry and re-validated on the server.** All comparisons use calendar dates in the trip timezone (default `Asia/Kolkata`):
  `eligible(member, expense_date) = joined_date <= max(expense_date, trip.start_date) AND (left_at is null OR left_date >= expense_date)`
  - Pre-trip grace: anyone who joined on or before `trip.start_date` is eligible for pre-trip costs.
  - Leaving on Day D: charged for Day D, not Day D+1 onwards.
  - Admin override: only admins can include an ineligible person (`override = true`), shown with an "added by admin" badge.
- **D5. Members are separate from accounts.** A member row can exist with no login (guest added by admin). A real user can claim it later.
- **D6. Identity is Supabase anonymous auth plus a display name per trip.** One tap to join, no sign-up wall.
- **D7. Join codes are 8 characters from a 31-character unambiguous alphabet** (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`, no I, L, O, 0, 1), shown as `XXXX-XXXX`. Admins can rotate the code.
- **D8. Write paths.** Trips, members, expenses, splits, closing, and payments go through Postgres RPC functions (`security definer`, validated, atomic). Clients have no direct insert/update/delete rights on those tables. Stops use direct table writes under RLS.
- **D9. Soft delete for expenses and stops** (`deleted_at`). Enables undo, audit trail, and Realtime without DELETE-event limitations.
- **D10. Route legs live on the predecessor stop** as `mode_to_next`. Origin and destination are derived (first and last non-deleted stop). Inserting a stop between A and B copies A's `mode_to_next` onto the new stop.
- **D11. Stop order uses fractional-indexing keys** in a `text` column with `COLLATE "C"`. Ties are broken by `id`.
- **D12. Optimistic concurrency.** Editable rows (`stops`, `expenses`) have a `version` integer bumped by a `touch_row()` trigger. Stops use `update ... where version = expected`; expense RPCs take `expected_version` and raise `VERSION_CONFLICT`.
- **D13. Settlement is derived, never stored as truth.** Computed deterministically from expenses, splits, and payments. An LLM never touches money.
- **D14. A closed trip is read-only,** enforced in RLS and in every RPC (except recorded payments in E1 if implemented).
- **D15. The client generates expense UUIDs.** Retries and double-taps are idempotent.
- **D16. Currency and timezone are locked once the first expense exists.**
- **D17. One timezone helper.** All day-boundary logic goes through `tripDate(iso, tz)` and `dayNumber(date, startDate)`. Never call `toLocaleDateString` in business logic.

## 2. Tech Stack & Architecture

- **Framework:** Next.js (App Router), React, TypeScript (`strict: true`, `target: ES2020`)
- **UI:** Tailwind CSS, shadcn/ui, `lucide-react`, `sonner`
- **Backend:** Supabase (Postgres, Anonymous Auth, RLS, Realtime)
- **State & Forms:** TanStack Query (`staleTime: 15_000`), Zod
- **Route & Charts:** `fractional-indexing`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`, `recharts` (dynamically imported)
- **Testing:** Vitest, `fast-check`
- **Deployment:** Vercel

## 3. Design System

- `primary`: `#1B1464` (deep indigo)
- `primary-soft`: `#EEF0FF`
- `accent`: `#FF8A2B` (warm orange — never small text on white)
- `positive`: `#0F7B4A` (always paired with `+` / "you get")
- `negative`: `#C5221F` (always paired with `−` / "you owe")
- `bg` / `surface`: `#F7F7FB` / `#FFFFFF`
- `text` / `muted`: `#14142B` / `#5E5E7A`
- Spacing: 4-pt base (8/12/16/24), radii 12 (cards) / 16 (sheets) / full (chips), min touch target 44×44 px, `tabular-nums` for money.
