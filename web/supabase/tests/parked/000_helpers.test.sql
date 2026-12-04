-- Installs test helpers into a `tests` schema (local database only).
-- Runs first (files are ordered by name) and is committed so the other test
-- files, which each run in a rolled-back transaction, can use the helpers.
begin;
create extension if not exists pgtap with schema extensions;

drop schema if exists tests cascade;
create schema tests;
grant usage on schema tests to anon, authenticated;

-- Fixed ids from supabase/seed.sql
create function tests.hotel_a() returns uuid language sql immutable as $$ select 'aaaaaaaa-0000-4000-8000-000000000001'::uuid $$;
create function tests.hotel_b() returns uuid language sql immutable as $$ select 'bbbbbbbb-0000-4000-8000-000000000001'::uuid $$;
create function tests.admin_a() returns uuid language sql immutable as $$ select 'aaaaaaaa-0000-4000-8000-0000000000a1'::uuid $$;
create function tests.staff_a() returns uuid language sql immutable as $$ select 'aaaaaaaa-0000-4000-8000-0000000000a2'::uuid $$;
create function tests.admin_b() returns uuid language sql immutable as $$ select 'bbbbbbbb-0000-4000-8000-0000000000b1'::uuid $$;
create function tests.staff_b() returns uuid language sql immutable as $$ select 'bbbbbbbb-0000-4000-8000-0000000000b2'::uuid $$;
create function tests.platform() returns uuid language sql immutable as $$ select '00000000-0000-4000-8000-0000000000ad'::uuid $$;
create function tests.robot_a() returns uuid language sql immutable as $$ select 'aaaaaaaa-0000-4000-8000-0000000000e1'::uuid $$;
create function tests.robot_b() returns uuid language sql immutable as $$ select 'bbbbbbbb-0000-4000-8000-0000000000e1'::uuid $$;

create function tests.room(p_hotel uuid, p_number text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.rooms where hotel_id = p_hotel and number = p_number
$$;

-- ---------------------------------------------------------------- identities
create function tests.clear_identity() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end $$;

create function tests.as_user(p_uid uuid, p_app_meta jsonb default '{}'::jsonb) returns void
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated', 'app_metadata', p_app_meta)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function tests.as_platform_admin() returns void language sql as $$
  select tests.as_user(tests.platform(), '{"platform_admin": true}'::jsonb)
$$;

create function tests.as_guest(p_stay uuid, p_access_version integer default 1) returns void
language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('role', 'anon', 'app_role', 'guest', 'stay_id', p_stay,
                       'access_version', p_access_version)::text, true);
  perform set_config('role', 'anon', true);
end $$;

create function tests.as_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;

-- Row count of a table restricted to one hotel, evaluated as the current role.
create function tests.visible(p_table text, p_hotel uuid) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from public.%I where hotel_id = $1', p_table) into n using p_hotel;
  return n;
end $$;

-- ---------------------------------------------------------------- fixtures
-- One active stay + one robot-dispatched request (status 'arrived', so a
-- compartment PIN exists) per hotel, plus a telemetry event, an alert and
-- robot credentials. Call as postgres at the top of a test transaction.
create function tests.stay(p_hotel uuid, p_room text, p_id uuid,
                           p_starts timestamptz default now() - interval '1 hour',
                           p_ends   timestamptz default now() + interval '2 days',
                           p_status public.stay_status default 'active')
returns uuid language sql as $$
  insert into public.stays (id, hotel_id, room_id, guest_last_name, pin_hash, token_hash, starts_at, ends_at, status)
  values (p_id, p_hotel, tests.room(p_hotel, p_room), 'Okonkwo',
          'scrypt$test-only-placeholder-hash', encode(extensions.digest(p_id::text, 'sha256'), 'hex'),
          p_starts, p_ends, p_status)
  returning id
$$;

create function tests.create_fixtures() returns void language plpgsql as $$
declare
  h uuid; s uuid; r uuid; robot uuid; tag text;
begin
  foreach tag in array array['a', 'b'] loop
    h     := case tag when 'a' then tests.hotel_a() else tests.hotel_b() end;
    robot := case tag when 'a' then tests.robot_a() else tests.robot_b() end;
    s := tests.stay(h, '101', (case tag when 'a' then 'aaaaaaaa' else 'bbbbbbbb' end || '-1111-4000-8000-000000000001')::uuid);
    r := (case tag when 'a' then 'aaaaaaaa' else 'bbbbbbbb' end || '-2222-4000-8000-000000000001')::uuid;

    insert into public.requests (id, hotel_id, stay_id, room_id, client_request_id)
    values (r, h, s, tests.room(h, '101'), gen_random_uuid());
    insert into public.request_items (hotel_id, request_id, catalog_item_id, item_name, unit_price_minor, quantity)
    select h, r, ci.id, ci.name, ci.price_minor, 1 from public.catalog_items ci
     where ci.hotel_id = h and ci.name = 'Fresh towels';

    update public.requests set status = 'accepted' where id = r;
    update public.requests set assigned_runner_type = 'robot', assigned_robot_id = robot, status = 'loading' where id = r;
    update public.requests set status = 'en_route' where id = r;
    update public.requests set status = 'arrived' where id = r;

    insert into public.robot_events (hotel_id, robot_id, kind, type, payload)
    values (h, robot, 'telemetry', 'heartbeat', '{"battery": 80}');
    insert into public.alerts (hotel_id, robot_id, type, message)
    values (h, robot, 'low_battery', 'Battery below 20%');
    insert into public.robot_credentials (robot_id, hotel_id, mqtt_username, device_key_hash)
    values (robot, h, 'robot-' || tag, 'scrypt$test-only-placeholder-hash');
  end loop;
end $$;

grant execute on all functions in schema tests to anon, authenticated;

select plan(1);
select pass('test helpers installed');
select * from finish();
commit;
