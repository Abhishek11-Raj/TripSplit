-- supabase/migrations/0002_rls.sql

-- Helper predicates. security definer lets them read members without recursing into RLS.
create or replace function public.is_trip_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.trip_id = t and m.user_id = auth.uid());
$$;

create or replace function public.is_active_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m
                 where m.trip_id = t and m.user_id = auth.uid() and m.left_at is null);
$$;

create or replace function public.is_trip_admin(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m
                 where m.trip_id = t and m.user_id = auth.uid() and m.role = 'admin' and m.left_at is null);
$$;

create or replace function public.trip_is_open(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trips where id = t and status = 'open');
$$;

create or replace function public.my_member_id(t uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.members where trip_id = t and user_id = auth.uid();
$$;

-- Read access: members of the trip only.
create policy trips_select    on public.trips         for select to authenticated using (public.is_trip_member(id));
create policy members_select  on public.members       for select to authenticated using (public.is_trip_member(trip_id));
create policy stops_select    on public.stops         for select to authenticated using (public.is_trip_member(trip_id));
create policy expenses_select on public.expenses      for select to authenticated using (public.is_trip_member(trip_id));
create policy splits_select   on public.expense_splits for select to authenticated using (public.is_trip_member(trip_id));
create policy activity_select on public.activity_log  for select to authenticated using (public.is_trip_member(trip_id));

-- Direct writes: stops only, by active members, while the trip is open.
-- There is no delete policy, because stops are soft-deleted with an update.
create policy stops_insert on public.stops for insert to authenticated
  with check (public.is_active_member(trip_id) and public.trip_is_open(trip_id));
create policy stops_update on public.stops for update to authenticated
  using      (public.is_active_member(trip_id) and public.trip_is_open(trip_id))
  with check (public.is_active_member(trip_id) and public.trip_is_open(trip_id));

-- Defence in depth: privileges as well as policies.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant insert, update on public.stops to authenticated;

-- Functions are private by default. Each RPC is granted explicitly in later migrations.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_trip_member(uuid), public.is_active_member(uuid),
  public.is_trip_admin(uuid), public.trip_is_open(uuid), public.my_member_id(uuid) to authenticated;
