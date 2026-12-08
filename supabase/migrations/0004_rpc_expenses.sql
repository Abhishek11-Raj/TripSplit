-- supabase/migrations/0004_rpc_expenses.sql

-- Same rule as lib/finance/eligibility.ts, in trip-timezone calendar dates.
create or replace function public.member_eligible_on(p_member uuid, p_date date) returns boolean
language sql stable security definer set search_path = public as $$
  select (m.joined_at at time zone t.timezone)::date <= greatest(p_date, t.start_date)
     and (m.left_at is null or (m.left_at at time zone t.timezone)::date >= p_date)
  from public.members m join public.trips t on t.id = m.trip_id
  where m.id = p_member;
$$;

-- Internal: validates and writes the split rows of one expense.
create or replace function public._write_splits(
  p_expense uuid, p_trip uuid, p_amount bigint, p_type split_kind, p_date date, p_splits jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_admin boolean := public.is_trip_admin(p_trip);
  v_override boolean;
  v_sum bigint := 0;
  v_min bigint;
  v_max bigint;
begin
  if jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'NO_SPLITS';
  end if;
  for r in
    select (x->>'member_id')::uuid as member_id,
           (x->>'amount_minor')::bigint as amount_minor,
           coalesce((x->>'override')::boolean, false) as override
    from jsonb_array_elements(p_splits) x
  loop
    if r.amount_minor is null or r.amount_minor <= 0 then raise exception 'INVALID_SPLIT'; end if;
    if not exists (select 1 from public.members where id = r.member_id and trip_id = p_trip) then
      raise exception 'INVALID_MEMBER';
    end if;
    v_override := false;
    if not coalesce(public.member_eligible_on(r.member_id, p_date), false) then
      if not (r.override and v_admin) then raise exception 'NOT_ELIGIBLE'; end if;
      v_override := true;
    end if;
    insert into public.expense_splits (expense_id, trip_id, member_id, amount_minor, override)
    values (p_expense, p_trip, r.member_id, r.amount_minor, v_override);
    v_sum := v_sum + r.amount_minor;
    v_min := least(coalesce(v_min, r.amount_minor), r.amount_minor);
    v_max := greatest(coalesce(v_max, r.amount_minor), r.amount_minor);
  end loop;
  if v_sum <> p_amount then raise exception 'SPLIT_SUM_MISMATCH'; end if;
  if p_type = 'equal' and v_max - v_min > 1 then raise exception 'UNEVEN_EQUAL_SPLIT'; end if;
end $$;

create or replace function public.create_expense(
  p_id uuid, p_trip uuid, p_title text, p_amount_minor bigint, p_category expense_category, p_date date,
  p_paid_by uuid, p_split_type split_kind, p_is_fixed boolean, p_notes text, p_splits jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.is_active_member(p_trip) then raise exception 'FORBIDDEN'; end if;
  if not public.trip_is_open(p_trip) then raise exception 'TRIP_CLOSED'; end if;
  if exists (select 1 from public.expenses where id = p_id) then
    if exists (select 1 from public.expenses where id = p_id and trip_id = p_trip) then
      return p_id;
    end if;
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.members where id = p_paid_by and trip_id = p_trip) then
    raise exception 'INVALID_MEMBER';
  end if;
  insert into public.expenses (id, trip_id, title, amount_minor, category, expense_date, paid_by, split_type, is_fixed, notes)
  values (p_id, p_trip, trim(p_title), p_amount_minor, p_category, p_date, p_paid_by, p_split_type, p_is_fixed,
          nullif(trim(coalesce(p_notes, '')), ''));
  perform public._write_splits(p_id, p_trip, p_amount_minor, p_split_type, p_date, p_splits);
  perform public._log(p_trip, 'expense.created', 'expense', p_id,
                      jsonb_build_object('title', trim(p_title), 'amount_minor', p_amount_minor));
  return p_id;
end $$;

create or replace function public.update_expense(
  p_id uuid, p_expected_version int, p_title text, p_amount_minor bigint, p_category expense_category, p_date date,
  p_paid_by uuid, p_split_type split_kind, p_is_fixed boolean, p_notes text, p_splits jsonb
) returns int language plpgsql security definer set search_path = public as $$
declare e public.expenses;
begin
  select * into e from public.expenses where id = p_id for update;
  if not found or e.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
  if not public.is_active_member(e.trip_id) then raise exception 'FORBIDDEN'; end if;
  if not public.trip_is_open(e.trip_id) then raise exception 'TRIP_CLOSED'; end if;
  if e.created_by is distinct from auth.uid() and not public.is_trip_admin(e.trip_id) then
    raise exception 'FORBIDDEN';
  end if;
  if e.version <> p_expected_version then raise exception 'VERSION_CONFLICT'; end if;
  if not exists (select 1 from public.members where id = p_paid_by and trip_id = e.trip_id) then
    raise exception 'INVALID_MEMBER';
  end if;
  delete from public.expense_splits where expense_id = p_id;
  update public.expenses set title = trim(p_title), amount_minor = p_amount_minor, category = p_category,
         expense_date = p_date, paid_by = p_paid_by, split_type = p_split_type, is_fixed = p_is_fixed,
         notes = nullif(trim(coalesce(p_notes, '')), '')
   where id = p_id;
  perform public._write_splits(p_id, e.trip_id, p_amount_minor, p_split_type, p_date, p_splits);
  perform public._log(e.trip_id, 'expense.updated', 'expense', p_id, jsonb_build_object('title', trim(p_title)));
  return e.version + 1;
end $$;

create or replace function public.delete_expense(p_id uuid, p_expected_version int default null)
returns void language plpgsql security definer set search_path = public as $$
declare e public.expenses;
begin
  select * into e from public.expenses where id = p_id for update;
  if not found or e.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
  if not public.is_active_member(e.trip_id) then raise exception 'FORBIDDEN'; end if;
  if not public.trip_is_open(e.trip_id) then raise exception 'TRIP_CLOSED'; end if;
  if e.created_by is distinct from auth.uid() and not public.is_trip_admin(e.trip_id) then
    raise exception 'FORBIDDEN';
  end if;
  if p_expected_version is not null and e.version <> p_expected_version then raise exception 'VERSION_CONFLICT'; end if;
  update public.expenses set deleted_at = now() where id = p_id;
  perform public._log(e.trip_id, 'expense.deleted', 'expense', p_id, jsonb_build_object('title', e.title));
end $$;

create or replace function public.restore_expense(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e public.expenses;
begin
  select * into e from public.expenses where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.is_active_member(e.trip_id) then raise exception 'FORBIDDEN'; end if;
  if not public.trip_is_open(e.trip_id) then raise exception 'TRIP_CLOSED'; end if;
  if e.created_by is distinct from auth.uid() and not public.is_trip_admin(e.trip_id) then
    raise exception 'FORBIDDEN';
  end if;
  update public.expenses set deleted_at = null where id = p_id;
  perform public._log(e.trip_id, 'expense.restored', 'expense', p_id, jsonb_build_object('title', e.title));
end $$;

grant execute on function
  public.member_eligible_on(uuid, date),
  public.create_expense(uuid, uuid, text, bigint, expense_category, date, uuid, split_kind, boolean, text, jsonb),
  public.update_expense(uuid, int, text, bigint, expense_category, date, uuid, split_kind, boolean, text, jsonb),
  public.delete_expense(uuid, int),
  public.restore_expense(uuid)
to authenticated;
