-- supabase/migrations/0003_rpc_trips.sql

create or replace function public._gen_join_code() returns text language plpgsql as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   -- 31 unambiguous characters
  b bytea := extensions.gen_random_bytes(8);
  code text := '';
  i int;
begin
  for i in 0..7 loop
    code := code || substr(alphabet, 1 + (get_byte(b, i) % 31), 1);
  end loop;
  return code;
end $$;

create or replace function public._log(p_trip uuid, p_action text, p_entity text, p_entity_id uuid, p_meta jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.activity_log (trip_id, actor, action, entity, entity_id, meta)
  values (p_trip, (select id from public.members where trip_id = p_trip and user_id = auth.uid()),
          p_action, p_entity, p_entity_id, p_meta);
$$;

create or replace function public.create_trip(
  p_name text, p_origin text, p_destination text, p_start date, p_end date,
  p_currency text default 'INR', p_timezone text default 'Asia/Kolkata', p_display_name text default 'Me'
) returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid; code text; tries int := 0; m uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_end < p_start then raise exception 'INVALID_DATES'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then raise exception 'INVALID_TIMEZONE'; end if;
  loop
    code := public._gen_join_code();
    begin
      insert into public.trips (name, origin, destination, start_date, end_date, currency, timezone, join_code)
      values (trim(p_name), trim(p_origin), trim(p_destination), p_start, p_end, upper(p_currency), p_timezone, code)
      returning id into t;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise; end if;
    end;
  end loop;

  -- The founder is charged from trip start even if the trip is created afterwards.
  insert into public.members (trip_id, user_id, display_name, role, joined_at)
  values (t, auth.uid(), trim(p_display_name), 'admin',
          least(now(), (p_start::timestamp at time zone p_timezone)));

  insert into public.stops (trip_id, position, name)
  values (t, 'a0', trim(p_origin)), (t, 'a1', trim(p_destination));

  perform public._log(t, 'trip.created', 'trip', t);
  return t;
end $$;

-- Public preview for the join page. Exposes only what the code holder needs to see.
create or replace function public.preview_trip(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t public.trips;
begin
  select * into t from public.trips
   where join_code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));
  if not found then return null; end if;
  return jsonb_build_object(
    'id', t.id, 'name', t.name, 'origin', t.origin, 'destination', t.destination,
    'start_date', t.start_date, 'end_date', t.end_date, 'status', t.status,
    'already_member', public.is_trip_member(t.id),
    'member_count', (select count(*) from public.members where trip_id = t.id),
    'unclaimed', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'display_name', m.display_name) order by m.created_at)
                           from public.members m
                           where m.trip_id = t.id and m.user_id is null and m.left_at is null), '[]'::jsonb));
end $$;

-- Join as a new member, or claim an existing guest row. Idempotent.
create or replace function public.join_trip(p_code text, p_display_name text, p_claim uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t public.trips; m uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into t from public.trips
   where join_code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));
  if not found then raise exception 'INVALID_CODE'; end if;

  select id into m from public.members where trip_id = t.id and user_id = auth.uid();
  if found then return t.id; end if;
  if t.status = 'closed' then raise exception 'TRIP_CLOSED'; end if;

  if p_claim is not null then
    update public.members set user_id = auth.uid()
     where id = p_claim and trip_id = t.id and user_id is null
     returning id into m;
    if m is null then raise exception 'CLAIM_UNAVAILABLE'; end if;
    perform public._log(t.id, 'member.claimed', 'member', m);
  else
    insert into public.members (trip_id, user_id, display_name)
    values (t.id, auth.uid(), trim(p_display_name)) returning id into m;   -- joined_at = now()
    perform public._log(t.id, 'member.joined', 'member', m, jsonb_build_object('name', trim(p_display_name)));
  end if;
  return t.id;
end $$;

create or replace function public.add_guest(p_trip uuid, p_name text, p_joined_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t public.trips; m uuid;
begin
  if not public.is_trip_admin(p_trip) then raise exception 'FORBIDDEN'; end if;
  select * into t from public.trips where id = p_trip;
  if t.status = 'closed' then raise exception 'TRIP_CLOSED'; end if;
  insert into public.members (trip_id, display_name, joined_at)
  values (p_trip, trim(p_name),
          coalesce(p_joined_at, least(now(), (t.start_date::timestamp at time zone t.timezone))))
  returning id into m;
  perform public._log(p_trip, 'member.guest_added', 'member', m, jsonb_build_object('name', trim(p_name)));
  return m;
end $$;

create or replace function public.set_member_role(p_member uuid, p_role member_role)
returns void language plpgsql security definer set search_path = public as $$
declare mem public.members;
begin
  select * into mem from public.members where id = p_member;
  if not found or not public.is_trip_admin(mem.trip_id) then raise exception 'FORBIDDEN'; end if;
  if not public.trip_is_open(mem.trip_id) then raise exception 'TRIP_CLOSED'; end if;
  if p_role = 'admin' and mem.user_id is null then raise exception 'GUEST_CANNOT_ADMIN'; end if;
  if mem.role = 'admin' and p_role = 'member' and
     (select count(*) from public.members
       where trip_id = mem.trip_id and role = 'admin' and left_at is null) <= 1 then
    raise exception 'LAST_ADMIN';
  end if;
  update public.members set role = p_role where id = p_member;
  perform public._log(mem.trip_id, 'member.role', 'member', p_member, jsonb_build_object('role', p_role));
end $$;

-- Mark as left from a given moment. NULL means rejoin. Admins can do anyone; members can do themselves.
create or replace function public.set_member_left(p_member uuid, p_left_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare mem public.members;
begin
  select * into mem from public.members where id = p_member;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not (public.is_trip_admin(mem.trip_id) or mem.user_id = auth.uid()) then raise exception 'FORBIDDEN'; end if;
  if not public.trip_is_open(mem.trip_id) then raise exception 'TRIP_CLOSED'; end if;
  if p_left_at is not null and p_left_at < mem.joined_at then raise exception 'LEFT_BEFORE_JOINED'; end if;
  if p_left_at is not null and mem.role = 'admin' and
     (select count(*) from public.members
       where trip_id = mem.trip_id and role = 'admin' and left_at is null) <= 1 then
    raise exception 'LAST_ADMIN';
  end if;
  update public.members set left_at = p_left_at where id = p_member;
  perform public._log(mem.trip_id, case when p_left_at is null then 'member.rejoined' else 'member.left' end,
                      'member', p_member, jsonb_build_object('at', p_left_at));
end $$;

-- Admin corrects the date a person is charged from (late-added friend, backfilled trip).
create or replace function public.set_member_joined(p_member uuid, p_joined_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare mem public.members;
begin
  select * into mem from public.members where id = p_member;
  if not found or not public.is_trip_admin(mem.trip_id) then raise exception 'FORBIDDEN'; end if;
  if not public.trip_is_open(mem.trip_id) then raise exception 'TRIP_CLOSED'; end if;
  if mem.left_at is not null and p_joined_at > mem.left_at then raise exception 'LEFT_BEFORE_JOINED'; end if;
  update public.members set joined_at = p_joined_at where id = p_member;
  perform public._log(mem.trip_id, 'member.joined_changed', 'member', p_member, jsonb_build_object('at', p_joined_at));
end $$;

create or replace function public.unlink_member(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare mem public.members;
begin
  select * into mem from public.members where id = p_member;
  if not found or not public.is_trip_admin(mem.trip_id) then raise exception 'FORBIDDEN'; end if;
  if mem.role = 'admin' then raise exception 'DEMOTE_FIRST'; end if;
  update public.members set user_id = null where id = p_member;
  perform public._log(mem.trip_id, 'member.unlinked', 'member', p_member);
end $$;

create or replace function public.rotate_join_code(p_trip uuid) returns text
language plpgsql security definer set search_path = public as $$
declare code text;
begin
  if not public.is_trip_admin(p_trip) then raise exception 'FORBIDDEN'; end if;
  loop
    code := public._gen_join_code();
    begin
      update public.trips set join_code = code where id = p_trip;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  perform public._log(p_trip, 'trip.code_rotated', 'trip', p_trip);
  return code;
end $$;

create or replace function public.update_trip(
  p_trip uuid, p_name text, p_origin text, p_destination text,
  p_start date, p_end date, p_currency text, p_timezone text
) returns void language plpgsql security definer set search_path = public as $$
declare t public.trips;
begin
  if not public.is_trip_admin(p_trip) then raise exception 'FORBIDDEN'; end if;
  select * into t from public.trips where id = p_trip;
  if t.status = 'closed' then raise exception 'TRIP_CLOSED'; end if;
  if p_end < p_start then raise exception 'INVALID_DATES'; end if;
  if (upper(p_currency) <> t.currency or p_timezone <> t.timezone)
     and exists (select 1 from public.expenses where trip_id = p_trip) then
    raise exception 'LOCKED_AFTER_EXPENSES';
  end if;
  update public.trips set name = trim(p_name), origin = trim(p_origin), destination = trim(p_destination),
    start_date = p_start, end_date = p_end, currency = upper(p_currency), timezone = p_timezone
   where id = p_trip;
  perform public._log(p_trip, 'trip.updated', 'trip', p_trip);
end $$;

grant execute on function
  public.create_trip(text, text, text, date, date, text, text, text),
  public.preview_trip(text),
  public.join_trip(text, text, uuid),
  public.add_guest(uuid, text, timestamptz),
  public.set_member_role(uuid, member_role),
  public.set_member_left(uuid, timestamptz),
  public.set_member_joined(uuid, timestamptz),
  public.unlink_member(uuid),
  public.rotate_join_code(uuid),
  public.update_trip(uuid, text, text, text, date, date, text, text)
to authenticated;
