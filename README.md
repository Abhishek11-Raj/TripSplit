# TripSplit

Plan a multi-stop group trip, track shared expenses, and settle up fairly, with people who join late or leave early.

One tap on **Try demo trip** opens a prefilled Rajasthan trip that reproduces the golden scenario.

## Features

Core:
- Trips with name, origin, destination, dates, timezone, and base currency; invite by link or 8-character code (`XXXX-XXXX`); admin and member roles
- Join mid-trip (join time recorded); mark people as left from a given time; guests without accounts that can be claimed later
- Multi-stop route with any number of stops; add, edit, soft-delete with Undo, drag to reorder, insert between two stops; six travel modes per leg (`mode_to_next`); arrival, departure, stay, and notes per stop
- Optional route map with numbered stops, mode-coloured legs, per-leg travel estimates, and an explicit “Find on map” geocoding action
- Expenses with category, date, payer, and split among chosen people; equal and exact splits; fixed/pre-booked costs; largest-remainder rounding
- Live balances, ledger drill-down per person, and a settlement plan with the minimum number of payments
- Closing a trip makes it read-only at the database level and shows total, per-person spend, category chart, day chart, paid vs consumed table, and settlement
- Real-time sync via Supabase Realtime (with 8s polling fallback) and optimistic concurrency conflict handling
- CSV export from the Summary: one row per active expense with the exact recorded per-member shares, integer minor-unit formatting, RFC 4180 escaping, Unicode support, and a local Blob download
- Per-category budgets on the Summary with budget-vs-actual bars, remaining or over-budget status, admin inline editing, and a spending-pace line on Expenses
- Record settlement payments (full or partial) with payment history and undo, UPI deep links and copyable UPI details, and WhatsApp / copy settlement sharing — payments are user-confirmed records, never bank-verified
- Optional AI travel guides per route stop (cached on the stop) and quick expense drafts that parse natural language locally first, with a Gemini fallback only for low-confidence text — AI only suggests and extracts; deterministic code validates and saves all money data

## Tech stack

Next.js (App Router), React, TypeScript (strict), Tailwind CSS, shadcn/ui, TanStack Query, Zod, Recharts, dnd-kit, fractional-indexing, Leaflet + React Leaflet + OpenStreetMap, Supabase (Postgres, RLS, Realtime, anonymous auth), Vitest, fast-check.

## Setup

1. `npm install`
2. Create a Supabase project, enable anonymous sign-ins, and link it with `npx supabase link`
3. `npm run db:push` to apply `supabase/migrations` (`0001_schema` through `0010_payments`)
4. Copy `.env.example` to `.env.local` and fill `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. `npm run dev`; run tests with `npm test`

## Environment variables

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public by design, protected by RLS)
- `GEMINI_API_KEY`, `CRON_SECRET` (server-only, optional)

## Route map and travel estimates

The Route tab has a List / Map toggle. The map is loaded through a client-only dynamic import with SSR disabled, so the route editor and stop list keep working even if the map chunk, Leaflet, or the tile server is unavailable. Numbered markers follow stop order, legs are coloured by travel mode, and the view fits all stops that have coordinates. Stops without coordinates are skipped.

Map tiles and attribution are provided by [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The map is optional and needs no API key.

“Find on map” is an explicit action: stop names are never geocoded while typing. Nominatim requests are serialised at most one per second, time out after six seconds, and handle missing results, rate limits, or offline errors by showing a toast while the app carries on. Successful coordinates are saved on the existing stop row (shared by the whole group) and reused, so each place is looked up only once; saves keep the stop version check and rebase on a concurrent edit.

Travel distances and times are rough estimates only: straight-line Haversine distance multiplied by a per-mode detour factor, with a fixed speed and overhead per mode. They are clearly labelled as estimates, are never used in expense, balance, or settlement calculations, and are not live navigation directions.

## How the late-joiner and early-leaver rule works

Every person has a join time (`joined_at`) and an optional leave time (`left_at`). For an expense dated `D` in the trip timezone, a person is eligible if they joined on or before the later of `D` and the trip start date (`pre-trip grace`), and they have not left before `D`. So a person who joins on Day 4 is not charged for Day 1 and 2 expenses, someone who leaves on Day 5 is still charged for Day 5 but not Day 6, and anyone who joined before the trip started is charged for pre-trip bookings. The Add Expense sheet pre-selects only eligible people and locks the rest. An admin can include an ineligible person explicitly, which is stored (`override = true`) and flagged. The server re-checks every save in `create_expense` / `update_expense`, so the rule cannot be bypassed from the client. Shares are snapshotted per expense, so later joins or leaves never change past expenses.

## How rounding and settlement work

Money is stored as integer minor units (`bigint` paise/cents). Equal splits use the largest-remainder method: everyone gets the floor of their share and the leftover units go to the people with the largest remainders, with ties rotated by an FNV-1a hash of the expense `id` so one person does not always absorb the extra paisa. A deferred database trigger (`assert_split_sum`) rejects any expense whose shares do not add up exactly to the total.

Balance = amount paid minus amount consumed. The payer's own share is part of consumed, so nobody owes themselves. Settlement is computed from net balances, so circular debts cancel automatically. For up to 14 people the app finds the minimum number of payments with a subset DP over zero-sum groups; above that it uses the greedy largest-creditor-versus-largest-debtor method (at most `n - 1` payments). All of this is deterministic TypeScript with unit and property tests. No AI is involved in any money calculation.

## CSV export

The Summary has an **Export CSV** action for both open previews and closed trips. It downloads `TripSplit-<trip-name>.csv` entirely in the browser: one row per active (non-deleted) expense, with date, day number, title, category, total amount, payer, and one column per trip member containing the exact recorded `expense_splits` amount. Shares are never recalculated, so a recorded zero share stays `0.00` and a member without a split row for that expense is left blank. Minor units become major units with integer/string arithmetic, respecting the trip currency's decimal precision (for example JPY has no decimals). Fields containing commas, double quotes, or newlines are quoted per RFC 4180, and Unicode names and titles are preserved. No data leaves the device.

## Budgets and spending pace

The Summary has a **Budget vs actual** section. Each category with spending or a budget shows the actual total from active expenses, the budget, the remaining or over-budget amount, and a percentage. Categories over 80% are marked near the limit; categories without a budget still show their actual spend. Trip admins can add or edit a category budget inline, including before any spending is recorded. Budgets are stored per trip and category, can never be negative, and cannot change on a closed trip. All amounts are integer minor units; only the displayed percentage is approximate.

The Expenses tab shows a compact pace line built from the trip dates and today in the trip timezone: before the trip it counts down, during the trip it shows the current day and average spend per elapsed trip day, and after the trip it shows the average per day across the whole trip. Soft-deleted expenses are excluded. Pace is informational only and never changes balances or settlements.

## Payments, UPI and WhatsApp sharing

The Balances tab can record a settlement payment against any suggested transfer: **Mark as paid** records the full amount, **Other amount** records a partial payment, and both go through the `record_payment` RPC with a client-generated UUID so retries cannot duplicate. Recorded payments enter the same balance maths as transfers — the payer's net position increases by the amount paid and the receiver's decreases — and the remaining settlement plan is recalculated immediately. A **Payments made** history below the plan shows sender, receiver, amount, date and note, with **Undo** (soft delete via `delete_payment`) for the payment creator or a trip admin.

Payments are user-reported: TripSplit records them from the user's confirmation and never treats them as bank-verified. Opening a UPI app never marks anything as paid; the payer still presses **Mark as paid** after completing the transfer.

Each member can save their own UPI ID on the People tab (**My UPI ID**, validated server-side by `set_upi_id`). On an INR trip, when the signed-in user is the suggested payer and the receiver has a valid UPI ID, the transfer card shows a **Pay with UPI** deep link built from integer minor units, plus copyable UPI ID and payment details for desktop. Otherwise it shows the receiver's UPI ID with a Copy button, or "Ask … for their UPI ID". **Share on WhatsApp** and **Copy settlement summary** share the current remaining plan (after recorded payments) using real trip and member names.

Closed trips are read-only for trip expenses, members, stops and budgets. Recording and undoing payments remains allowed so participants can settle their outstanding balances.

## AI travel guides and quick expense drafts (optional)

Two AI-assisted features sit on top of the deterministic app. AI never calculates, splits or settles money and never submits an expense; it only suggests guide text and pre-fills the existing forms for review.

- **Stop guides (E4-A):** when enabled, each stop card shows an **AI Travel Guide** action both inline under the stop name and in the stop’s three-dot menu (Edit → AI Travel Guide → Move up → Move down → Delete), for START, intermediate and DESTINATION stops alike. The sheet presents a structured, location-specific guide — Overview, Why visit, Best time, Recommended duration, Top attractions, Things to do, Local food, History and culture, and Travel tips — generated server-side by Gemini from the stop name plus bounded context (stop notes, coordinates when set, planned stay, and trip origin/destination/dates), validated against a bounded schema, and labelled “AI suggestion — double-check before you go”. Guides are cached on the stop row (`ai_guide`, `ai_guide_for`, `ai_guide_at`, including the generating model) under the existing stops RLS, so the whole group shares one guide: `GET /api/ai/stop-guide?stopId=…` retrieves it without calling the provider, `POST /api/ai/stop-guide` generates or returns the cache, and the sheet’s **Regenerate** button (`{ stopId, regenerate: true }`) forces a fresh guide that replaces the cache. Renaming a stop invalidates the cached guide. If generation fails, the sheet shows “Ideas are unavailable right now” and that stop’s action hides for five minutes; the Route page keeps working.
- **Quick expense drafts (E4-B):** the Add Expense sheet has a one-line **Quick draft** box (for example “Riya paid 2400 for dinner, split between all three”). A deterministic parser (`lib/finance/quick-parse.ts`) runs first and needs no API key. Only when it cannot confidently resolve amount/payer/participants does the sheet call the Gemini fallback, which returns names as plain text; application code resolves them by exact, then case-insensitive, then unique-prefix matching, reports unmatched or ambiguous names, and pre-fills the normal form. Nothing is saved automatically.

Both routes act with the caller’s Supabase token (RLS stays authoritative; no service role), use an 8-second timeout, bounded JSON output validated with Zod, and a per-user limit of 10 AI generations per hour keyed by verified user ID. The limiter is in-memory per server instance, so on serverless platforms it is a per-instance best effort, not a globally shared quota; provider quotas remain the backstop. Without a configured key the routes return 501 and the rest of the app is unaffected.

To enable AI: obtain a key in Google AI Studio, set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.8-flash` server-side (locally or in Vercel — never with a `NEXT_PUBLIC_` prefix), set `NEXT_PUBLIC_AI_ENABLED=1`, then restart the local server or redeploy Vercel.

## Concurrency and real-time

Expense saves are atomic database functions with client-generated UUIDs, so retries cannot duplicate. Edits carry a `version` and a row lock (`FOR UPDATE`), and a stale edit gets `VERSION_CONFLICT`. Stops use fractional-index keys (`COLLATE "C"`), so inserts and reorders touch one row each. Realtime patches the cache; if the socket drops, the app polls every 8 seconds.

## Security

Row Level Security is enabled on every table. Writes to `trips`, `members`, `expenses`, `expense_splits`, per-category `budgets`, and `payments` go exclusively through `security definer` RPC functions granted only to `authenticated`; clients have no direct insert, update or delete access to those tables. A closed trip is read-only for expenses, members, stops and budgets at the database level, with recording and undoing payments as the deliberate exception described above. The optional AI routes run server-side with the caller’s own token, keep the Gemini key exclusively in `GEMINI_API_KEY`, and never expose user prompts or financial data to the model beyond the bounded text being drafted. No secrets are stored in the repository.

## Testing

`npm test` runs the finance (including the deterministic quick parser), route, share, form-logic and AI-schema/limiter unit tests with a mocked Gemini transport (Vitest + fast-check). Integration tests (`rls.test.ts`, `expenses.rpc.test.ts`, `balances.crosscheck.test.ts`, `concurrency.test.ts`, `budgets.rpc.test.ts`, `payments.rpc.test.ts`, `ai.rpc.test.ts`) self-skip when Supabase env vars are not set and run against a live project when configured; the AI route suite mocks Gemini so test runs do not spend API quota.

## Demo trip numbers

Total ₹12,600.00. Aman +₹4,900.00; Riya −₹1,700.00; Karan −₹2,900.00; Neha −₹300.00. Settlement: Karan pays Aman ₹2,900.00; Riya pays Aman ₹1,700.00; Neha pays Aman ₹300.00.

## Declarations

Boilerplate: `create-next-app`, `shadcn/ui` component patterns. Open-source libraries are listed in `package.json`.

## Known limitations

- Rejoining after leaving does not remove the gap in between; expenses entered later include the person unless unticked
- Anonymous accounts are tied to a browser; admins can unlink and people can claim their name again via the invite link
