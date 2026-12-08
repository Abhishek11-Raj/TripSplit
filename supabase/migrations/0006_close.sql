-- supabase/migrations/0006_close.sql
create or replace function public.close_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_trip_admin(p_trip) then raise exception 'FORBIDDEN'; end if;
  update public.trips set status = 'closed', closed_at = coalesce(closed_at, now())
   where id = p_trip and status = 'open';
  if found then perform public._log(p_trip, 'trip.closed', 'trip', p_trip); end if;
end $$;

create or replace function public.reopen_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_trip_admin(p_trip) then raise exception 'FORBIDDEN'; end if;
  update public.trips set status = 'open', closed_at = null where id = p_trip and status = 'closed';
  if found then perform public._log(p_trip, 'trip.reopened', 'trip', p_trip); end if;
end $$;

grant execute on function public.close_trip(uuid), public.reopen_trip(uuid) to authenticated;
