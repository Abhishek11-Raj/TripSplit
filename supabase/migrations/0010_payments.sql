-- supabase/migrations/0010_payments.sql
-- E1: recorded settlement payments between trip members.
--
-- A payment is a user-confirmed record that money changed hands outside
-- TripSplit; it is never bank-verified. Payments enter the balance maths as
-- transfers (payer net increases, receiver net decreases), so the remaining
-- settlement plan shrinks as people pay.
--
-- Closed trips are read-only for expenses, members, stops and budgets, but
-- recording and undoing payments remains allowed so participants can settle
-- outstanding balances after closure. That is the one deliberate exception.

create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips(id) on delete cascade,
  from_member  uuid not null,
  to_member    uuid not null,
  amount_minor bigint not null check (amount_minor > 0 and amount_minor <= 100000000000),
  paid_on      date not null default current_date,
  note         text check (char_length(note) <= 200),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  check (from_member <> to_member),
  foreign key (from_member, trip_id) references public.members (id, trip_id),
  foreign key (to_member, trip_id)   references public.members (id, trip_id)
);

create index payments_trip_idx
  on public.payments (trip_id)
  where deleted_at is null;

alter table public.payments enable row level security;

-- Trip members can read their trip's payments. There are deliberately no
-- insert/update/delete policies or grants: every write goes through the
-- validated RPC functions below.
create policy payments_select on public.payments
  for select to authenticated
  using (public.is_trip_member(trip_id));

revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;

-- Realtime: add payments to the publication if it is not already a member.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'payments'
  ) then
    alter publication supabase_realtime add table public.payments;
  end if;
end $$;

-- Record a payment. Client-generated UUIDs make retries idempotent: the same
-- UUID with the same parties and amount returns the existing payment instead
-- of creating a duplicate. A UUID reused with different details is rejected.
-- There is intentionally no trip_is_open() check: payments may be recorded
-- after a trip closes.
create or replace function public.record_payment(
  p_id uuid, p_trip uuid, p_from uuid, p_to uuid, p_amount bigint, p_note text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := public.my_member_id(p_trip);
  existing public.payments;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if me is null or not public.is_active_member(p_trip) then
    raise exception 'FORBIDDEN';
  end if;
  if me <> p_from and me <> p_to and not public.is_trip_admin(p_trip) then
    raise exception 'FORBIDDEN';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000000 then
    raise exception 'INVALID_PAYMENT';
  end if;
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'INVALID_PAYMENT';
  end if;
  if char_length(coalesce(v_note, '')) > 200 then
    raise exception 'INVALID_PAYMENT';
  end if;
  if not exists (select 1 from public.members where id = p_from and trip_id = p_trip)
     or not exists (select 1 from public.members where id = p_to and trip_id = p_trip) then
    raise exception 'INVALID_MEMBER';
  end if;

  if p_id is null then
    p_id := gen_random_uuid();
  end if;

  select * into existing from public.payments where id = p_id;
  if found then
    if existing.trip_id = p_trip
       and existing.from_member = p_from
       and existing.to_member = p_to
       and existing.amount_minor = p_amount then
      return p_id;
    end if;
    raise exception 'INVALID_PAYMENT';
  end if;

  insert into public.payments (id, trip_id, from_member, to_member, amount_minor, note)
  values (p_id, p_trip, p_from, p_to, p_amount, v_note);

  perform public._log(p_trip, 'payment.recorded', 'payment', p_id,
    jsonb_build_object(
      'amount_minor', p_amount,
      'from_member', p_from,
      'to_member', p_to
    ));

  return p_id;
end $$;

-- Soft-delete a payment (undo). Only the payment creator or a trip admin may
-- undo, and undo is allowed after trip closure for the same reason payments
-- are recordable after closure.
create or replace function public.delete_payment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.payments;
begin
  select * into p from public.payments where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if not public.is_active_member(p.trip_id) then
    raise exception 'FORBIDDEN';
  end if;
  if p.created_by is distinct from auth.uid() and not public.is_trip_admin(p.trip_id) then
    raise exception 'FORBIDDEN';
  end if;

  if p.deleted_at is null then
    update public.payments set deleted_at = now() where id = p_id;
    perform public._log(p.trip_id, 'payment.deleted', 'payment', p_id,
      jsonb_build_object(
        'amount_minor', p.amount_minor,
        'from_member', p.from_member,
        'to_member', p.to_member
      ));
  end if;
end $$;

-- Each member can set or clear only their own UPI ID.
create or replace function public.set_upi_id(p_member uuid, p_upi text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_upi text := nullif(trim(coalesce(p_upi, '')), '');
begin
  if not exists (
    select 1 from public.members where id = p_member and user_id = auth.uid()
  ) then
    raise exception 'FORBIDDEN';
  end if;
  if v_upi is not null and v_upi !~ '^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$' then
    raise exception 'INVALID_UPI';
  end if;

  update public.members set upi_id = v_upi where id = p_member;
end $$;

revoke execute on function
  public.record_payment(uuid, uuid, uuid, uuid, bigint, text),
  public.delete_payment(uuid),
  public.set_upi_id(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.record_payment(uuid, uuid, uuid, uuid, bigint, text),
  public.delete_payment(uuid),
  public.set_upi_id(uuid, text)
to authenticated;
