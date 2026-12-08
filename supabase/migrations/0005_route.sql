-- supabase/migrations/0005_route.sql

-- A trip always keeps at least two live stops (origin and destination).
create or replace function public.guard_min_stops() returns trigger language plpgsql as $$
begin
  if new.deleted_at is not null and old.deleted_at is null
     and (select count(*) from public.stops
           where trip_id = new.trip_id and deleted_at is null and id <> new.id) < 2 then
    raise exception 'MIN_TWO_STOPS';
  end if;
  return new;
end $$;
create trigger stops_min_two before update on public.stops
  for each row execute function public.guard_min_stops();

-- Rare repair: re-key every stop of a trip when fractional keys collide. Atomic.
create or replace function public.rebalance_stops(p_trip uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_active_member(p_trip) then raise exception 'FORBIDDEN'; end if;
  if not public.trip_is_open(p_trip) then raise exception 'TRIP_CLOSED'; end if;
  update public.stops s set position = x.pos
    from jsonb_to_recordset(p_items) as x(id uuid, pos text)
   where s.id = x.id and s.trip_id = p_trip;
end $$;
grant execute on function public.rebalance_stops(uuid, jsonb) to authenticated;
