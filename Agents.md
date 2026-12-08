Before implementing any feature, consult the original playbook and relevant specifications. Never assume that code generated in a previous session is correct. Verify existing implementation, tests and database state first.

# TripSplit Development Rules

1. Money is integer minor units. Never use floating point for money. Display formatting lives only in `lib/finance/money.ts`.
2. `lib/finance` and `lib/route` are pure: no React, no Supabase, no `Date.now()`, no randomness except an explicit seed argument.
3. Writes to `trips`, `members`, `expenses`, `expense_splits`, and `payments` go through RPC functions. Never add insert, update, or delete RLS policies to those tables.
4. Every table has RLS enabled. Never disable RLS and never use the service-role key.
5. Balances and settlements are derived. Never store them.
6. Dates are `YYYY-MM-DD` strings in the trip timezone. Use `tripDate` and `dayNumber` only.
7. Every function is granted explicitly to `authenticated` and never to `anon` or `public`.
8. Never commit secrets. Only `NEXT_PUBLIC_` variables may reach the browser.
9. Soft delete (`deleted_at`) for expenses and stops.
10. Stay inside the current phase. Do not rename or drop existing RPCs or columns. Migrations must stay backward compatible.
11. Finish every task with `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
12. If a requirement conflicts with these rules, stop and ask.

# TripSplit Development Rules

1. Money is integer minor units. Never use floating point for money. Display formatting lives only in `lib/finance/money.ts`.
2. `lib/finance` and `lib/route` are pure: no React, no Supabase, no `Date.now()`, no randomness except an explicit seed argument.
3. Writes to `trips`, `members`, `expenses`, `expense_splits`, and `payments` go through RPC functions. Never add insert, update, or delete RLS policies to those tables.
4. Every table has RLS enabled. Never disable RLS and never use the service-role key.
5. Balances and settlements are derived. Never store them.
6. Dates are `YYYY-MM-DD` strings in the trip timezone. Use `tripDate` and `dayNumber` only.
7. Every function is granted explicitly to `authenticated` and never to `anon` or `public`.
8. Never commit secrets. Only `NEXT_PUBLIC_` variables may reach the browser.
9. Soft delete (`deleted_at`) for expenses and stops.
10. Stay inside the current phase. Do not rename or drop existing RPCs or columns. Migrations must stay backward compatible.
11. Finish every task with `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
12. If a requirement conflicts with these rules, stop and ask.
