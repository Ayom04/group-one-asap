-- Guests: bound to one live stay; nothing outside it; nothing after checkout.
begin;
select plan(27);
select tests.create_fixtures();

-- Extra stays in Hotel A for window/revocation cases.
select tests.stay(tests.hotel_a(), '102', 'aaaaaaaa-1111-4000-8000-000000000002',
                  now() - interval '3 days', now() - interval '1 hour');                 -- expired, still 'active'
select tests.stay(tests.hotel_a(), '103', 'aaaaaaaa-1111-4000-8000-000000000003',
                  now() + interval '1 day', now() + interval '3 days');                  -- not started yet
select tests.stay(tests.hotel_a(), '104', 'aaaaaaaa-1111-4000-8000-000000000004');       -- live, checked out below
update public.stays set status = 'checked_out' where id = 'aaaaaaaa-1111-4000-8000-000000000004';

-- ================================================================ a live guest in Hotel A, room 101
select tests.as_guest('aaaaaaaa-1111-4000-8000-000000000001');

select is((select count(*) from public.hotels), 1::bigint, 'guest sees exactly one hotel');
select is((select id from public.hotels), tests.hotel_a(), '... and it is their own');
select is((select array_agg(number) from public.rooms), array['101'], 'guest sees only their own room');
select isnt(tests.visible('catalog_items', tests.hotel_a()), 0::bigint, 'guest sees their hotel''s menu');
select is(tests.visible('catalog_items', tests.hotel_b()), 0::bigint, 'guest sees no other hotel''s menu');
select is((select count(*) from public.catalog_items where not active), 0::bigint, 'guest sees only active items');
select is((select count(*) from public.requests), 1::bigint, 'guest sees their own request');
select is((select count(*) from public.request_items), 1::bigint, 'guest sees their own request items');
select matches((select compartment_pin from public.request_secrets), '^[0-9]{4}$',
               'guest reads the 4-digit compartment PIN once the robot has arrived');
select is((select count(*) from public.robots), 0::bigint, 'guest cannot see the robot fleet');
select is((select count(*) from public.alerts), 0::bigint, 'guest cannot see alerts');

select throws_ok($$select * from public.stays$$, '42501', null, 'guest cannot read stays (hashes live there)');
select throws_ok($$select * from public.memberships$$, '42501', null, 'guest cannot read staff list');
select throws_ok(
  format($$insert into public.requests (hotel_id, stay_id, room_id, client_request_id) values (%L, %L, %L, gen_random_uuid())$$,
         tests.hotel_a(), 'aaaaaaaa-1111-4000-8000-000000000001', tests.room(tests.hotel_a(), '101')),
  '42501', null, 'guest cannot insert requests directly (must use guest_place_request)');
select throws_ok($$update public.requests set status = 'delivered'$$, '42501', null,
                 'guest cannot update request status');

-- Placing a request: prices come from the catalog, not the client.
select lives_ok(
  format($$select public.guest_place_request('11111111-0000-4000-8000-000000000001',
           jsonb_build_array(jsonb_build_object('catalog_item_id', %L, 'quantity', 2),
                             jsonb_build_object('catalog_item_id', %L, 'quantity', 1, 'unit_price_minor', 1)))$$,
         (select id from public.catalog_items where name = 'Chapman'),
         (select id from public.catalog_items where name = 'Chapman')),
  'guest places a request through the RPC');
select is((select quantity from public.request_items ri join public.requests r on r.id = ri.request_id
            where r.client_request_id = '11111111-0000-4000-8000-000000000001'),
          3::smallint, 'duplicate lines are merged');
select is((select unit_price_minor from public.request_items ri join public.requests r on r.id = ri.request_id
            where r.client_request_id = '11111111-0000-4000-8000-000000000001'),
          350000::bigint, 'price is snapshotted from the catalog, client price ignored');

select throws_ok(
  format($$select public.guest_place_request(gen_random_uuid(), jsonb_build_array(jsonb_build_object('catalog_item_id', %L, 'quantity', 1)))$$,
         (select ci.id from public.catalog_items ci where ci.hotel_id = tests.hotel_b() limit 1)),
  'HR422', null, 'guest cannot order a Hotel B item (id guessed)');
select throws_ok(
  format($$select public.guest_place_request(gen_random_uuid(), jsonb_build_array(jsonb_build_object('catalog_item_id', %L, 'quantity', 99)))$$,
         (select id from public.catalog_items where name = 'Chapman')),
  'HR422', null, 'guest cannot exceed an item''s max quantity');

-- Revocation: an old JWT with a stale access_version sees nothing.
select tests.clear_identity();
update public.stays set access_version = access_version + 1 where id = 'aaaaaaaa-1111-4000-8000-000000000001';
select tests.as_guest('aaaaaaaa-1111-4000-8000-000000000001', 1);
select is((select count(*) from public.requests), 0::bigint, 'after an access reset, the old guest session sees nothing');

-- ================================================================ stays outside their window
select tests.as_guest('aaaaaaaa-1111-4000-8000-000000000002');
select is((select count(*) from public.catalog_items), 0::bigint, 'expired stay: guest sees nothing');
select throws_ok(
  format($$select public.guest_place_request(gen_random_uuid(), jsonb_build_array(jsonb_build_object('catalog_item_id', %L, 'quantity', 1)))$$,
         (select ci.id from public.catalog_items ci where ci.hotel_id = tests.hotel_a() limit 1)),
  'HR401', null, 'expired stay: guest cannot order');

select tests.as_guest('aaaaaaaa-1111-4000-8000-000000000003');
select is((select count(*) from public.catalog_items), 0::bigint, 'future stay: guest sees nothing yet');

-- checkout bumps access_version to 2; even a JWT claiming the new version fails because status is checked_out.
select tests.as_guest('aaaaaaaa-1111-4000-8000-000000000004', 1);
select is((select count(*) from public.hotels), 0::bigint, 'checked-out stay: saved session sees nothing');
select tests.as_guest('aaaaaaaa-1111-4000-8000-000000000004', 2);
select is((select count(*) from public.hotels), 0::bigint, 'checked-out stay: even a fresh session sees nothing');

-- Guest claims for a stay id that does not exist / is garbage.
select tests.clear_identity();
select set_config('request.jwt.claims', '{"role":"anon","app_role":"guest","stay_id":"not-a-uuid","access_version":1}', true);
set local role anon;
select is((select count(*) from public.hotels), 0::bigint, 'malformed guest claims see nothing (and do not error)');

select * from finish();
rollback;
