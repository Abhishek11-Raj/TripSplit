-- supabase/migrations/0009_budgets.sql
-- Per-category budgets for a trip. Actual spending is never stored here; it is
-- derived from the existing expense rows by the client-side finance helpers.

create table public.budgets (
  trip_id      uuid not null references public.trips(id) on delete cascade,
  category     expense_category not null,
  amount_minor bigint not null check (amount_minor >= 0),
  primary key (trip_id, category)
);

alter table public.budgets enable row level security;

-- Every trip member can read the trip's budgets. Reads are the only direct
-- table access; inserts, updates, and deletes go through set_budget().
create policy budgets_select on public.budgets
  for select to authenticated
  using (public.is_trip_member(trip_id));

revoke all on public.budgets from anon, authenticated;
grant select on public.budgets to authenticated;

create or replace function public.set_budget(
  p_trip uuid, p_category expense_category, p_amount bigint
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_trip_admin(p_trip) then raise exception 'FORBIDDEN'; end if;
  if not public.trip_is_open(p_trip) then raise exception 'TRIP_CLOSED'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'INVALID_BUDGET'; end if;

  insert into public.budgets (trip_id, category, amount_minor)
  values (p_trip, p_category, p_amount)
  on conflict (trip_id, category)
  do update set amount_minor = excluded.amount_minor;

  perform public._log(p_trip, 'budget.set', 'budget', null,
    jsonb_build_object('category', p_category, 'amount_minor', p_amount));
end $$;

revoke execute on function public.set_budget(uuid, expense_category, bigint)
from public, anon, authenticated;
grant execute on function public.set_budget(uuid, expense_category, bigint) to authenticated;
