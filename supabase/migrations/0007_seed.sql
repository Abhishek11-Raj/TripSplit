-- supabase/migrations/0007_seed.sql
create or replace function public._seed_expense(
  t uuid, p_title text, p_amt bigint, p_cat expense_category, p_date date, p_payer uuid, p_ids uuid[], p_fixed boolean default false
) returns void language plpgsql security definer set search_path = public as $$
declare e uuid := gen_random_uuid(); n int := array_length(p_ids, 1); i int;
begin
  insert into public.expenses (id, trip_id, title, amount_minor, category, expense_date, paid_by, split_type, is_fixed, created_by)
  values (e, t, p_title, p_amt, p_cat, p_date, p_payer, 'equal', p_fixed, auth.uid());
  for i in 1..n loop
    insert into public.expense_splits (expense_id, trip_id, member_id, amount_minor)
    values (e, t, p_ids[i], p_amt / n + case when i <= p_amt % n then 1 else 0 end);
  end loop;
end $$;

create or replace function public.seed_demo_trip(p_display_name text default 'Aman') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t uuid; a uuid; r uuid; k uuid; n uuid;
  d0 date := (now() at time zone 'Asia/Kolkata')::date - 5;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select id into t from public.trips where is_demo and created_by = auth.uid() order by created_at limit 1;
  if found then return t; end if;

  insert into public.trips (name, origin, destination, start_date, end_date, currency, timezone, join_code, is_demo)
  values ('Rajasthan Trip (demo)', 'Delhi', 'Udaipur', d0, d0 + 5, 'INR', 'Asia/Kolkata', public._gen_join_code(), true)
  returning id into t;

  insert into public.members (trip_id, user_id, display_name, role, joined_at)
  values (t, auth.uid(), coalesce(nullif(trim(p_display_name), ''), 'Aman'), 'admin', (d0 + time '09:00') at time zone 'Asia/Kolkata')
  returning id into a;
  insert into public.members (trip_id, display_name, joined_at)
  values (t, 'Riya', (d0 + time '09:00') at time zone 'Asia/Kolkata') returning id into r;
  insert into public.members (trip_id, display_name, joined_at)
  values (t, 'Karan', (d0 + time '09:00') at time zone 'Asia/Kolkata') returning id into k;
  insert into public.members (trip_id, display_name, joined_at)
  values (t, 'Neha', ((d0 + 3) + time '08:00') at time zone 'Asia/Kolkata') returning id into n;

  insert into public.stops (trip_id, position, name, mode_to_next, arrive_at, depart_at, stay_minutes, notes) values
    (t, 'a0',  'Delhi',   'train', null, (d0 + time '06:30') at time zone 'Asia/Kolkata', null, 'Morning train from New Delhi'),
    (t, 'a1',  'Jaipur',  'car',   (d0 + time '11:30') at time zone 'Asia/Kolkata', ((d0 + 2) + time '10:00') at time zone 'Asia/Kolkata', 2790, 'Hotel booked for two nights'),
    (t, 'a1V', 'Ajmer',   'car',   ((d0 + 2) + time '12:30') at time zone 'Asia/Kolkata', ((d0 + 2) + time '17:00') at time zone 'Asia/Kolkata', 270, 'Added on Day 3, between Jaipur and Pushkar'),
    (t, 'a2',  'Pushkar', 'bus',   ((d0 + 2) + time '18:00') at time zone 'Asia/Kolkata', ((d0 + 4) + time '09:00') at time zone 'Asia/Kolkata', 2340, 'Camel fair ground and the lake'),
    (t, 'a3',  'Udaipur', null,    ((d0 + 4) + time '17:00') at time zone 'Asia/Kolkata', ((d0 + 5) + time '10:00') at time zone 'Asia/Kolkata', 1020, 'Lake Pichola at sunset');

  perform public._seed_expense(t, 'Jaipur hotel (2 nights)', 900000, 'stay',      d0,     a, array[a, r, k],    true);
  perform public._seed_expense(t, 'Dinner in Jaipur',         240000, 'food',      d0 + 1, r, array[a, r, k]);
  perform public._seed_expense(t, 'Scooter rental',           120000, 'transport', d0 + 3, k, array[a, r, k, n]);

  perform public._log(t, 'trip.created', 'trip', t, jsonb_build_object('demo', true));
  return t;
end $$;

create or replace function public.reset_demo_trip() returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  delete from public.trips where is_demo and created_by = auth.uid();
  return public.seed_demo_trip();
end $$;

grant execute on function public.seed_demo_trip(text), public.reset_demo_trip() to authenticated;
