-- supabase/migrations/0011_ai_stop_guides.sql
-- E4-A: cache AI-generated stop guides on the stops row itself, so the cache
-- is shared with every trip member under the existing stops RLS policies and
-- no service-role access is ever needed. A cached guide is only valid while
-- ai_guide_for exactly matches the stop's current name; renaming a stop
-- therefore invalidates the old guide automatically.
--
-- No new policies or grants: reads use the existing stops_select policy and
-- writes use the existing direct stop-update permissions (active member,
-- open trip) with the row version checked by the caller.

alter table public.stops
  add column ai_guide jsonb,
  add column ai_guide_for text,
  add column ai_guide_at timestamptz;
