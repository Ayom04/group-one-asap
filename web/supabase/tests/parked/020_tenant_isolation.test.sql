-- Hotel A staff and admins can neither read nor write Hotel B data (and vice versa).
begin;
select plan(62);
select tests.create_fixtures();

-- ================================================================ reads
-- Staff of Hotel A: sees own hotel's rows in every tenant table, none of B's.
select tests.as_user(tests.staff_a());

select isnt(tests.visible(t, tests.hotel_a()), 0::bigint, format('staff A sees Hotel A %s', t))
from unnest(array[
  'hotels', 'memberships', 'floors', 'zones', 'rooms', 'stays', 'catalog_categories',
  'catalog_items', 'robots', 'requests', 'request_items', 'request_secrets',
  'robot_events', 'alerts'
]) as t;

select is(tests.visible(t, tests.hotel_b()), 0::bigint, format('staff A sees no Hotel B %s', t))
from unnest(array[
  'hotels', 'memberships', 'floors', 'zones', 'rooms', 'stays', 'catalog_categories',
  'catalog_items', 'robots', 'requests', 'request_items', 'request_secrets',
  'robot_events', 'alerts'
]) as t;

-- Unfiltered queries can't leak either.
select is((select count(*) from public.hotels), 1::bigint, 'staff A: unfiltered hotels returns only Hotel A');
select is((select count(*) from public.requests where hotel_id <> tests.hotel_a()), 0::bigint,
          'staff A: no request from any other hotel');
select is((select count(*) from public.audit_log), 0::bigint, 'plain staff cannot read the audit log');

-- Mirror check from Hotel B's side.
select tests.as_user(tests.staff_b());
select is(tests.visible('requests', tests.hotel_a()), 0::bigint, 'staff B sees no Hotel A requests');
select is(tests.visible('robots',   tests.hotel_a()), 0::bigint, 'staff B sees no Hotel A robots');
select is(tests.visible('stays',    tests.hotel_a()), 0::bigint, 'staff B sees no Hotel A stays');

-- Hotel admins: own audit log only.
select tests.as_user(tests.admin_a());
select isnt(tests.visible('audit_log', tests.hotel_a()), 0::bigint, 'admin A reads Hotel A audit log');
select is  (tests.visible('audit_log', tests.hotel_b()), 0::bigint, 'admin A cannot read Hotel B audit log');

-- ================================================================ writes (as admin A, the most privileged tenant role)
select throws_ok(
  format($$insert into public.floors (hotel_id, level, label) values (%L, 9, 'Roof')$$, tests.hotel_b()),
  '42501', null, 'admin A cannot create a floor in Hotel B');

select throws_ok(
  format($$insert into public.catalog_categories (hotel_id, name) values (%L, 'Hijacked')$$, tests.hotel_b()),
  '42501', null, 'admin A cannot add a catalog category to Hotel B');

select throws_ok(
  format($$insert into public.memberships (hotel_id, user_id, role, display_name) values (%L, %L, 'hotel_admin', 'Intruder')$$,
         tests.hotel_b(), tests.admin_a()),
  '42501', null, 'admin A cannot grant themselves a membership in Hotel B');

with u as (update public.rooms set active = false where hotel_id = tests.hotel_b() returning 1)
select is(count(*), 0::bigint, 'admin A cannot update Hotel B rooms') from u;

with u as (update public.catalog_items set price_minor = 1 where hotel_id = tests.hotel_b() returning 1)
select is(count(*), 0::bigint, 'admin A cannot reprice Hotel B catalog') from u;

with d as (delete from public.catalog_items where hotel_id = tests.hotel_b() returning 1)
select is(count(*), 0::bigint, 'admin A cannot delete Hotel B catalog items') from d;

with u as (update public.robots set name = 'Stolen' where hotel_id = tests.hotel_b() returning 1)
select is(count(*), 0::bigint, 'admin A cannot rename Hotel B robots') from u;

with u as (update public.hotels set name = 'Pwned' where id = tests.hotel_b() returning 1)
select is(count(*), 0::bigint, 'admin A cannot edit Hotel B hotel record') from u;

-- ================================================================ writes as staff A
select tests.as_user(tests.staff_a());

with u as (update public.requests set status = 'cancelled' where hotel_id = tests.hotel_b() returning 1)
select is(count(*), 0::bigint, 'staff A cannot cancel Hotel B requests') from u;

with u as (update public.stays set status = 'checked_out' where hotel_id = tests.hotel_b() returning 1)
select is(count(*), 0::bigint, 'staff A cannot check out Hotel B guests') from u;

with u as (update public.alerts set status = 'acknowledged' where hotel_id = tests.hotel_b() returning 1)
select is(count(*), 0::bigint, 'staff A cannot acknowledge Hotel B alerts') from u;

select throws_ok(
  format($$insert into public.stays (hotel_id, room_id, guest_last_name, pin_hash, token_hash, starts_at, ends_at)
           values (%L, %L, 'Eze', 'scrypt$placeholder-placeholder', repeat('a', 64), now(), now() + interval '1 day')$$,
         tests.hotel_b(), tests.room(tests.hotel_b(), '110')),
  '42501', null, 'staff A cannot create a stay in Hotel B');

-- Composite FKs: even within their own hotel's rows, staff cannot point at Hotel B objects.
insert into public.requests (id, hotel_id, stay_id, room_id, client_request_id)
values ('aaaaaaaa-2222-4000-8000-000000000099', tests.hotel_a(), 'aaaaaaaa-1111-4000-8000-000000000001',
        tests.room(tests.hotel_a(), '101'), gen_random_uuid());
update public.requests set status = 'accepted' where id = 'aaaaaaaa-2222-4000-8000-000000000099';
select throws_ok(
  format($$update public.requests set assigned_runner_type = 'robot', assigned_robot_id = %L where id = %L$$,
         tests.robot_b(), 'aaaaaaaa-2222-4000-8000-000000000099'),
  '23503', null, 'staff A cannot assign a Hotel B robot to a Hotel A request');

select throws_ok(
  format($$select public.set_on_duty(%L, true)$$, tests.hotel_b()),
  'HR403', null, 'staff A cannot clock in at Hotel B');

-- Plain staff cannot touch layout, catalog, robots or memberships of their own hotel.
select throws_ok(
  format($$insert into public.floors (hotel_id, level, label) values (%L, 9, 'Roof')$$, tests.hotel_a()),
  '42501', null, 'plain staff cannot edit hotel layout');

with u as (update public.memberships set role = 'hotel_admin' where user_id = tests.staff_a() returning 1)
select is(count(*), 0::bigint, 'plain staff cannot promote themselves to hotel_admin') from u;

-- Secrets stay secret.
select throws_ok($$select pin_hash from public.stays limit 1$$, '42501', null,
                 'staff cannot read stay PIN hashes');
select throws_ok($$select token_hash from public.stays limit 1$$, '42501', null,
                 'staff cannot read stay token hashes');
select throws_ok($$select * from public.robot_credentials$$, '42501', null,
                 'staff cannot read robot credentials');

-- ================================================================ schema-level integrity (even with full privileges)
select tests.clear_identity();
select throws_ok(
  format($$insert into public.rooms (hotel_id, floor_id, number)
           select %L, f.id, '999' from public.floors f where f.hotel_id = %L limit 1$$,
         tests.hotel_a(), tests.hotel_b()),
  '23503', null, 'composite FK: a Hotel A room cannot sit on a Hotel B floor');

select throws_ok(
  format($$insert into public.request_items (hotel_id, request_id, catalog_item_id, item_name, quantity)
           select %L, %L, ci.id, ci.name, 1 from public.catalog_items ci where ci.hotel_id = %L limit 1$$,
         tests.hotel_a(), 'aaaaaaaa-2222-4000-8000-000000000001', tests.hotel_b()),
  '23503', null, 'composite FK: a Hotel A request cannot contain a Hotel B catalog item');

-- ================================================================ platform admin and anonymous
select tests.as_platform_admin();
select is((select count(*) from public.hotels), 2::bigint, 'platform admin sees every hotel');
select isnt(tests.visible('requests', tests.hotel_b()), 0::bigint, 'platform admin sees Hotel B requests');

select tests.as_anon();
select is((select count(*) from public.hotels), 0::bigint, 'anonymous (no guest claims) sees no hotels');
select is((select count(*) from public.catalog_items), 0::bigint, 'anonymous sees no catalog');
select is((select count(*) from public.requests), 0::bigint, 'anonymous sees no requests');

select * from finish();
rollback;
