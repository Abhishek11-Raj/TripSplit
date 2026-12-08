-- supabase/migrations/0001_schema.sql
create extension if not exists pgcrypto;

create type trip_status      as enum ('open', 'closed');
create type member_role      as enum ('admin', 'member');
create type expense_category as enum ('stay', 'food', 'transport', 'activities', 'shopping', 'other');
create type split_kind       as enum ('equal', 'exact');
create type travel_mode      as enum ('car', 'bus', 'train', 'flight', 'bike', 'walk');

create table public.trips (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  origin      text not null,
  destination text not null,
  start_date  date not null,
  end_date    date not null,
  currency    char(3) not null default 'INR',
  timezone    text not null default 'Asia/Kolkata',
  join_code   text not null unique,
  status      trip_status not null default 'open',
  closed_at   timestamptz,
  is_demo     boolean not null default false,
  created_by  uuid not null default auth.uid() references auth.users(id),
  created_at  timestamptz not null default now(),
  check (end_date >= start_date)
);

create table public.members (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips(id) on delete cascade,
  user_id      uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 40),
  role         member_role not null default 'member',
  joined_at    timestamptz not null default now(),
  left_at      timestamptz,
  upi_id       text,
  created_at   timestamptz not null default now(),
  unique (id, trip_id),
  check (left_at is null or left_at >= joined_at)
);
create unique index members_trip_user_uidx on public.members (trip_id, user_id) where user_id is not null;
create index members_user_idx on public.members (user_id);
create index members_trip_idx on public.members (trip_id);

create table public.stops (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips(id) on delete cascade,
  position     text not null collate "C",
  name         text not null check (char_length(name) between 1 and 100),
  lat          double precision check (lat between -90 and 90),
  lng          double precision check (lng between -180 and 180),
  arrive_at    timestamptz,
  depart_at    timestamptz,
  stay_minutes integer check (stay_minutes is null or stay_minutes >= 0),
  notes        text check (char_length(notes) <= 1000),
  mode_to_next travel_mode,
  deleted_at   timestamptz,
  version      integer not null default 1,
  updated_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
create index stops_trip_pos_idx on public.stops (trip_id, position, id) where deleted_at is null;

create table public.expenses (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips(id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 100),
  amount_minor bigint not null check (amount_minor > 0 and amount_minor <= 100000000000),
  category     expense_category not null default 'other',
  expense_date date not null,
  paid_by      uuid not null,
  split_type   split_kind not null default 'equal',
  is_fixed     boolean not null default false,
  notes        text check (char_length(notes) <= 1000),
  created_by   uuid default auth.uid(),
  updated_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  version      integer not null default 1,
  unique (id, trip_id),
  foreign key (paid_by, trip_id) references public.members (id, trip_id)
);
create index expenses_trip_date_idx on public.expenses (trip_id, expense_date) where deleted_at is null;

create table public.expense_splits (
  expense_id   uuid not null,
  trip_id      uuid not null,
  member_id    uuid not null,
  amount_minor bigint not null check (amount_minor >= 0),
  override     boolean not null default false,
  primary key (expense_id, member_id),
  foreign key (expense_id, trip_id) references public.expenses (id, trip_id) on delete cascade,
  foreign key (member_id, trip_id)  references public.members  (id, trip_id)
);
create index splits_trip_idx   on public.expense_splits (trip_id);
create index splits_member_idx on public.expense_splits (member_id);

create table public.activity_log (
  id         bigint generated always as identity primary key,
  trip_id    uuid not null references public.trips(id) on delete cascade,
  actor      uuid,
  action     text not null,
  entity     text not null,
  entity_id  uuid,
  meta       jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_trip_idx on public.activity_log (trip_id, id desc);

-- Version bump on every update; trip_id is immutable.
create or replace function public.touch_row() returns trigger language plpgsql as $$
begin
  new.version    := old.version + 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  new.trip_id    := old.trip_id;
  return new;
end $$;
create trigger stops_touch    before update on public.stops    for each row execute function public.touch_row();
create trigger expenses_touch before update on public.expenses for each row execute function public.touch_row();

-- Splits must always sum to the expense total, checked at commit.
create or replace function public.assert_split_sum() returns trigger language plpgsql as $$
declare v_id uuid; v_total bigint; v_sum bigint;
begin
  if tg_table_name = 'expenses' then v_id := new.id;
  else v_id := coalesce(new.expense_id, old.expense_id); end if;
  select amount_minor into v_total from public.expenses where id = v_id;
  if v_total is null then return null; end if;
  select coalesce(sum(amount_minor), 0) into v_sum from public.expense_splits where expense_id = v_id;
  if v_sum <> v_total then
    raise exception 'SPLIT_SUM_MISMATCH: splits % <> total %', v_sum, v_total using errcode = '23514';
  end if;
  return null;
end $$;
create constraint trigger expenses_sum_chk after insert or update of amount_minor on public.expenses
  deferrable initially deferred for each row execute function public.assert_split_sum();
create constraint trigger splits_sum_chk after insert or update or delete on public.expense_splits
  deferrable initially deferred for each row execute function public.assert_split_sum();

-- Independent SQL cross-check of the TypeScript balance engine (used in tests).
create view public.trip_balances with (security_invoker = true) as
select m.trip_id, m.id as member_id, m.display_name,
  coalesce((select sum(e.amount_minor) from public.expenses e
            where e.paid_by = m.id and e.deleted_at is null), 0) as paid,
  coalesce((select sum(s.amount_minor) from public.expense_splits s
            join public.expenses e on e.id = s.expense_id
            where s.member_id = m.id and e.deleted_at is null), 0) as consumed
from public.members m;

-- Realtime
alter publication supabase_realtime add table
  public.trips, public.members, public.stops, public.expenses, public.expense_splits, public.activity_log;

-- RLS on from day one; policies arrive in 0002 (apply both together).
alter table public.trips          enable row level security;
alter table public.members        enable row level security;
alter table public.stops          enable row level security;
alter table public.expenses       enable row level security;
alter table public.expense_splits enable row level security;
alter table public.activity_log   enable row level security;
