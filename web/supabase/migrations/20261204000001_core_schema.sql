-- Core schema: tenants, physical layout, stays, catalog, requests, robots, logs.
--
-- Tenant integrity rule: every table carries hotel_id, and every reference to
-- another tenant-owned row is a composite FK (hotel_id, <parent>_id) against a
-- UNIQUE (hotel_id, id) on the parent. A row can therefore never point at a
-- row belonging to another hotel, even when written with the service role.

create schema if not exists app;
grant usage on schema app to anon, authenticated, service_role;

-- ---------------------------------------------------------------- enums
create type public.member_role      as enum ('hotel_admin', 'staff');
create type public.stay_status      as enum ('active', 'checked_out', 'cancelled');
create type public.request_status   as enum ('new', 'accepted', 'loading', 'en_route', 'arrived', 'delivered', 'cancelled');
create type public.runner_type      as enum ('human', 'robot');
create type public.robot_status     as enum ('offline', 'idle', 'busy', 'charging', 'stuck', 'error', 'locked');
create type public.theft_state      as enum ('normal', 'suspected', 'theft', 'recovered');
create type public.zone_kind        as enum ('lobby', 'corridor', 'lift', 'kitchen', 'dock', 'other');
create type public.robot_event_kind as enum ('telemetry', 'status', 'alert', 'command', 'ack');
create type public.alert_type       as enum ('theft', 'offline', 'stuck', 'low_battery', 'tamper');
create type public.alert_status     as enum ('open', 'acknowledged', 'resolved');
create type public.actor_type       as enum ('user', 'guest', 'robot', 'system');

-- ---------------------------------------------------------------- helpers
create function app.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- hotels
create table public.hotels (
  id                          uuid primary key default gen_random_uuid(),
  -- Mirrors id so that "every table has hotel_id" holds literally and
  -- policies stay uniform across tables.
  hotel_id                    uuid generated always as (id) stored,
  name                        text not null check (char_length(name) between 2 and 120),
  slug                        text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  timezone                    text not null default 'Africa/Lagos',
  currency                    char(3) not null default 'NGN',
  -- Theft rule "outside mapped zone": a simple circular geofence.
  geofence_lat                double precision check (geofence_lat between -90 and 90),
  geofence_lng                double precision check (geofence_lng between -180 and 180),
  geofence_radius_m           integer check (geofence_radius_m > 0),
  max_open_requests_per_room  smallint not null default 3 check (max_open_requests_per_room between 1 and 20),
  max_requests_per_hour       smallint not null default 10 check (max_requests_per_hour between 1 and 100),
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);
create trigger hotels_updated_at before update on public.hotels
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------- memberships
-- Staff and hotel admins. platform_admin is an app_metadata claim on the
-- auth user (only settable with the service role), not a row here.
create table public.memberships (
  hotel_id      uuid not null references public.hotels (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          public.member_role not null default 'staff',
  display_name  text not null check (char_length(display_name) between 1 and 80),
  on_duty       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (hotel_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);
create trigger memberships_updated_at before update on public.memberships
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------- layout
create table public.floors (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  level      smallint not null check (level between -5 and 200),
  label      text not null check (char_length(label) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (hotel_id, level),
  unique (hotel_id, id)
);

create table public.zones (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  floor_id   uuid not null,
  name       text not null check (char_length(name) between 1 and 60),
  kind       public.zone_kind not null default 'corridor',
  created_at timestamptz not null default now(),
  unique (hotel_id, id),
  unique (floor_id, name),
  foreign key (hotel_id, floor_id) references public.floors (hotel_id, id) on delete cascade
);

create table public.rooms (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  floor_id   uuid not null,
  zone_id    uuid,
  number     text not null check (number ~ '^[A-Za-z0-9-]{1,10}$'),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hotel_id, number),
  unique (hotel_id, id),
  foreign key (hotel_id, floor_id) references public.floors (hotel_id, id),
  foreign key (hotel_id, zone_id)  references public.zones (hotel_id, id)
);
create trigger rooms_updated_at before update on public.rooms
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------- stays
-- A guest's access grant. The QR token and PIN are never stored in clear:
-- token_hash is sha256 of the 128-bit token (looked up by hash), pin_hash is a
-- salted slow hash produced by the server. Access is valid only while the stay
-- is active and now() is inside [starts_at, ends_at). Bumping access_version
-- revokes every guest session issued so far.
create table public.stays (
  id               uuid primary key default gen_random_uuid(),
  hotel_id         uuid not null references public.hotels (id) on delete cascade,
  room_id          uuid not null,
  guest_last_name  text not null check (char_length(guest_last_name) between 1 and 80),
  pin_hash         text not null check (char_length(pin_hash) between 20 and 300),
  token_hash       text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  status           public.stay_status not null default 'active',
  access_version   integer not null default 1 check (access_version > 0),
  failed_attempts  smallint not null default 0 check (failed_attempts >= 0),
  locked_until     timestamptz,
  created_by       uuid references auth.users (id) on delete set null,
  checked_out_at   timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (hotel_id, id),
  foreign key (hotel_id, room_id) references public.rooms (hotel_id, id)
);
-- One active stay per room (multiple phones share the same stay).
create unique index stays_one_active_per_room on public.stays (room_id) where status = 'active';
create index stays_hotel_status_idx on public.stays (hotel_id, status, ends_at);
create trigger stays_updated_at before update on public.stays
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------- catalog
create table public.catalog_categories (
  id         uuid primary key default gen_random_uuid(),
  hotel_id   uuid not null references public.hotels (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  sort_order smallint not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (hotel_id, name),
  unique (hotel_id, id)
);

create table public.catalog_items (
  id                uuid primary key default gen_random_uuid(),
  hotel_id          uuid not null references public.hotels (id) on delete cascade,
  category_id       uuid not null,
  name              text not null check (char_length(name) between 1 and 80),
  description       text check (char_length(description) <= 240),
  -- Minor units (kobo for NGN). NULL = complimentary.
  price_minor       bigint check (price_minor >= 0),
  active            boolean not null default true,
  robot_deliverable boolean not null default true,
  max_quantity      smallint not null default 5 check (max_quantity between 1 and 20),
  sort_order        smallint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (hotel_id, id),
  foreign key (hotel_id, category_id) references public.catalog_categories (hotel_id, id)
);
create index catalog_items_hotel_idx on public.catalog_items (hotel_id, category_id, sort_order);
create trigger catalog_items_updated_at before update on public.catalog_items
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------- robots
create table public.robots (
  id                 uuid primary key default gen_random_uuid(),
  hotel_id           uuid not null references public.hotels (id) on delete cascade,
  name               text not null check (char_length(name) between 1 and 40),
  model              text,
  active             boolean not null default true,
  status             public.robot_status not null default 'offline',
  battery            smallint check (battery between 0 and 100),
  last_seen_at       timestamptz,
  floor_id           uuid,
  zone_id            uuid,
  lat                double precision check (lat between -90 and 90),
  lng                double precision check (lng between -180 and 180),
  theft_state        public.theft_state not null default 'normal',
  locked             boolean not null default false,
  current_request_id uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (hotel_id, name),
  unique (hotel_id, id),
  foreign key (hotel_id, floor_id) references public.floors (hotel_id, id),
  foreign key (hotel_id, zone_id)  references public.zones (hotel_id, id)
);
create trigger robots_updated_at before update on public.robots
  for each row execute function app.set_updated_at();

-- Device secrets live apart from robots so no client role can ever select them.
create table public.robot_credentials (
  robot_id        uuid primary key,
  hotel_id        uuid not null,
  mqtt_username   text not null unique,
  device_key_hash text not null,
  rotated_at      timestamptz not null default now(),
  foreign key (hotel_id, robot_id) references public.robots (hotel_id, id) on delete cascade
);

-- ---------------------------------------------------------------- requests
create table public.requests (
  id                   uuid primary key default gen_random_uuid(),
  hotel_id             uuid not null references public.hotels (id) on delete cascade,
  stay_id              uuid not null,
  room_id              uuid not null,
  status               public.request_status not null default 'new',
  assigned_runner_type public.runner_type,
  assigned_robot_id    uuid,
  assigned_staff_id    uuid references auth.users (id) on delete set null,
  note                 text check (char_length(note) <= 280),
  -- Idempotency key from the guest device: retries on a flaky connection
  -- return the same request instead of creating duplicates.
  client_request_id    uuid not null,
  cancel_reason        text check (char_length(cancel_reason) <= 200),
  created_at           timestamptz not null default now(),
  accepted_at          timestamptz,
  loading_at           timestamptz,
  en_route_at          timestamptz,
  arrived_at           timestamptz,
  delivered_at         timestamptz,
  cancelled_at         timestamptz,
  updated_at           timestamptz not null default now(),
  unique (hotel_id, id),
  unique (stay_id, client_request_id),
  check (
    (assigned_runner_type = 'robot' and assigned_robot_id is not null)
    or (assigned_runner_type is distinct from 'robot' and assigned_robot_id is null)
  ),
  foreign key (hotel_id, stay_id)           references public.stays (hotel_id, id),
  foreign key (hotel_id, room_id)           references public.rooms (hotel_id, id),
  foreign key (hotel_id, assigned_robot_id) references public.robots (hotel_id, id)
);
create index requests_queue_idx on public.requests (hotel_id, status, created_at);
create index requests_room_open_idx on public.requests (room_id) where status not in ('delivered', 'cancelled');
create index requests_stay_idx on public.requests (stay_id, created_at);
create trigger requests_updated_at before update on public.requests
  for each row execute function app.set_updated_at();

alter table public.robots
  add foreign key (hotel_id, current_request_id) references public.requests (hotel_id, id) on delete set null (current_request_id);

create table public.request_items (
  id              uuid primary key default gen_random_uuid(),
  hotel_id        uuid not null,
  request_id      uuid not null,
  catalog_item_id uuid not null,
  -- Snapshots: later catalog edits never rewrite past orders.
  item_name       text not null,
  unit_price_minor bigint check (unit_price_minor >= 0),
  quantity        smallint not null check (quantity between 1 and 20),
  foreign key (hotel_id, request_id)      references public.requests (hotel_id, id) on delete cascade,
  foreign key (hotel_id, catalog_item_id) references public.catalog_items (hotel_id, id)
);
create index request_items_request_idx on public.request_items (request_id);

-- The PIN the guest types on the robot to open its compartment. Generated at
-- dispatch, readable by the guest only once the robot has arrived, deleted
-- once the request is finished.
create table public.request_secrets (
  request_id      uuid primary key,
  hotel_id        uuid not null,
  compartment_pin text not null check (compartment_pin ~ '^[0-9]{4}$'),
  created_at      timestamptz not null default now(),
  foreign key (hotel_id, request_id) references public.requests (hotel_id, id) on delete cascade
);

-- ---------------------------------------------------------------- telemetry, alerts, audit
create table public.robot_events (
  id          bigint generated always as identity primary key,
  hotel_id    uuid not null,
  robot_id    uuid not null,
  kind        public.robot_event_kind not null,
  type        text not null check (char_length(type) between 1 and 60),
  payload     jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  foreign key (hotel_id, robot_id) references public.robots (hotel_id, id) on delete cascade
);
create index robot_events_robot_idx on public.robot_events (robot_id, occurred_at desc);
create index robot_events_hotel_idx on public.robot_events (hotel_id, received_at desc);

create table public.alerts (
  id              uuid primary key default gen_random_uuid(),
  hotel_id        uuid not null references public.hotels (id) on delete cascade,
  robot_id        uuid,
  type            public.alert_type not null,
  status          public.alert_status not null default 'open',
  message         text not null check (char_length(message) <= 280),
  data            jsonb not null default '{}'::jsonb,
  opened_at       timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references auth.users (id) on delete set null,
  resolved_at     timestamptz,
  foreign key (hotel_id, robot_id) references public.robots (hotel_id, id) on delete cascade
);
-- At most one live alert of each type per robot.
create unique index alerts_one_live_per_robot_type on public.alerts (robot_id, type)
  where status in ('open', 'acknowledged');
create index alerts_hotel_idx on public.alerts (hotel_id, status, opened_at desc);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  hotel_id    uuid not null references public.hotels (id) on delete cascade,
  actor_type  public.actor_type not null,
  actor_id    text,
  action      text not null,
  entity      text not null,
  entity_id   text,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_hotel_idx on public.audit_log (hotel_id, created_at desc);
