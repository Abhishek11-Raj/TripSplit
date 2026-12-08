-- supabase/migrations/0008_health_check.sql
-- Minimal health probe: reveals only whether the core table exists.
-- Runs as definer so it does not require anon SELECT on public.trips, and
-- exposes no rows, writes, or user information.

create or replace function public.health_check()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select to_regclass('public.trips') is not null;
$$;

revoke all on function public.health_check()
from public, anon, authenticated;

grant execute on function public.health_check()
to anon, authenticated;
