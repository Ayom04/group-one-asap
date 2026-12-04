-- Local/demo seed. One fictional Lagos hotel, 3 floors x 10 rooms,
-- zones, a catalog, two robots, and demo logins.
-- Demo password for every seeded user (LOCAL ONLY): demo-password-1
--
-- Fixed UUIDs keep tests and demos deterministic:
--   Hotel A  Palmgrove Hotel, Ikoyi            aaaaaaaa-0000-4000-8000-000000000001

-- ---------------------------------------------------------------- users
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
       extensions.crypt('demo-password-1', extensions.gen_salt('bf')), now(),
       u.app_meta, jsonb_build_object('display_name', u.name), now(), now(), '', '', '', ''
from (values
  ('00000000-0000-4000-8000-0000000000ad'::uuid, 'platform@demo.test',  'Platform Admin',
     '{"provider":"email","providers":["email"],"platform_admin":true}'::jsonb),
  ('aaaaaaaa-0000-4000-8000-0000000000a1'::uuid, 'admin@palmgrove.test', 'Funmi Adebayo',
     '{"provider":"email","providers":["email"]}'::jsonb),
  ('aaaaaaaa-0000-4000-8000-0000000000a2'::uuid, 'desk@palmgrove.test',  'Chidi Okafor',
     '{"provider":"email","providers":["email"]}'::jsonb)
) as u(id, email, name, app_meta);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email like '%.test';

-- ---------------------------------------------------------------- hotels
insert into public.hotels (id, name, slug, geofence_lat, geofence_lng, geofence_radius_m) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Palmgrove Hotel, Ikoyi', 'palmgrove-ikoyi', 6.4541, 3.4346, 150);

insert into public.memberships (hotel_id, user_id, role, display_name, on_duty) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-0000000000a1', 'hotel_admin', 'Funmi Adebayo', true),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-0000000000a2', 'staff',       'Chidi Okafor',  true);

-- ---------------------------------------------------------------- floors, zones, rooms
insert into public.floors (hotel_id, level, label)
select h.id, lvl, case lvl when 1 then 'Ground floor' else 'Floor ' || lvl end
from public.hotels h cross join generate_series(1, 3) lvl;

insert into public.zones (hotel_id, floor_id, name, kind)
select f.hotel_id, f.id, z.name, z.kind::public.zone_kind
from public.floors f
cross join (values ('Lift lobby', 'lift'), ('East wing', 'corridor'), ('West wing', 'corridor')) z(name, kind);

insert into public.zones (hotel_id, floor_id, name, kind)
select f.hotel_id, f.id, z.name, z.kind::public.zone_kind
from public.floors f
cross join (values ('Reception', 'lobby'), ('Kitchen', 'kitchen'), ('Robot dock', 'dock')) z(name, kind)
where f.level = 1;

-- Rooms x01–x05 on the east wing, x06–x10 on the west wing.
insert into public.rooms (hotel_id, floor_id, zone_id, number)
select f.hotel_id, f.id, z.id, (f.level * 100 + n)::text
from public.floors f
cross join generate_series(1, 10) n
join public.zones z on z.floor_id = f.id
 and z.name = case when n <= 5 then 'East wing' else 'West wing' end;

-- ---------------------------------------------------------------- catalog
insert into public.catalog_categories (hotel_id, name, sort_order)
select h.id, c.name, c.ord
from public.hotels h
cross join (values ('Amenities', 1), ('Drinks', 2), ('Food', 3), ('Essentials', 4)) c(name, ord);

-- Prices in kobo (₦1 = 100 kobo). NULL = complimentary.
insert into public.catalog_items (hotel_id, category_id, name, description, price_minor, max_quantity, sort_order, robot_deliverable)
select c.hotel_id, c.id, i.name, i.descr, i.price, i.maxq, i.ord, i.robot
from public.catalog_categories c
join (values
  ('Amenities',  'Fresh towels',            'Two bath towels and a hand towel',           null::bigint, 3, 1, true),
  ('Amenities',  'Extra pillow',            'Soft or firm — tell us in the note',         null,         2, 2, true),
  ('Amenities',  'Toiletries kit',          'Toothbrush, paste, shower gel, comb',        null,         2, 3, true),
  ('Amenities',  'Slippers',                'One pair, one size fits most',               null,         2, 4, true),
  ('Drinks',     'Bottled water (75cl)',    'Chilled',                                    50000,        6, 1, true),
  ('Drinks',     'Chapman',                 'House recipe, served over ice',              350000,       4, 2, true),
  ('Drinks',     'Malt drink',              'Chilled can',                                120000,       6, 3, true),
  ('Drinks',     'Zobo',                    'Hibiscus, ginger and pineapple',             250000,       4, 4, true),
  ('Food',       'Jollof rice & chicken',   'Smoky party jollof, grilled chicken, plantain', 850000,     4, 1, true),
  ('Food',       'Pepper soup (goat meat)', 'Hot, with a side of agidi',                  750000,       4, 2, true),
  ('Food',       'Suya platter',            'Beef suya, onions, tomatoes, yaji',          650000,       4, 3, true),
  ('Food',       'Club sandwich & fries',   'Chicken, egg, beef bacon',                   700000,       4, 4, true),
  ('Essentials', 'Phone charger (USB-C)',   'Loan — please return at checkout',           null,         1, 1, true),
  ('Essentials', 'Phone charger (Lightning)', 'Loan — please return at checkout',         null,         1, 2, true),
  ('Essentials', 'Iron and board',          'Brought by a staff member',                  null,         1, 3, false),
  ('Essentials', 'Adapter plug (UK)',       'Loan — please return at checkout',           null,         1, 4, true)
) i(cat, name, descr, price, maxq, ord, robot) on i.cat = c.name;

-- ---------------------------------------------------------------- robots
insert into public.robots (id, hotel_id, name, model, status, battery, last_seen_at, floor_id, zone_id, lat, lng)
select r.id, r.hotel_id, r.name, 'Courier M1', 'idle', r.battery, now(), f.id, z.id, h.geofence_lat, h.geofence_lng
from (values
  ('aaaaaaaa-0000-4000-8000-0000000000e1'::uuid, 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'Ada',   92),
  ('aaaaaaaa-0000-4000-8000-0000000000e2'::uuid, 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'Bisi',  64)
) r(id, hotel_id, name, battery)
join public.hotels h on h.id = r.hotel_id
join public.floors f on f.hotel_id = r.hotel_id and f.level = 1
join public.zones z on z.floor_id = f.id and z.name = 'Robot dock';

-- ---------------------------------------------------------------- demo history (today)
-- Delivered requests from earlier today so the dashboard stats are meaningful
-- in a demo. Inserted with triggers off (session_replication_role = replica)
-- because the business triggers would stamp every timestamp with now().
set session_replication_role = replica;

insert into public.stays (id, hotel_id, room_id, guest_last_name, pin_hash, token_hash, starts_at, ends_at, status, checked_out_at)
select gen_random_uuid(), r.hotel_id, r.id, 'Demo guest', 'scrypt$demo-history-not-a-real-hash',
       encode(extensions.gen_random_bytes(32), 'hex'),
       now() - interval '2 days', now() - interval '5 minutes', 'checked_out', now() - interval '5 minutes'
from public.rooms r
where r.number in ('105', '203', '208', '301', '306', '309');

with base as (
  select s.id as stay_id, s.hotel_id, s.room_id, n,
         -- spread over the last ~7 hours (never before midnight), busier ~2-3 hours ago
         greatest(date_trunc('day', now()) + interval '1 minute',
                  now() - make_interval(mins => (array[410, 365, 300, 190, 175, 160, 150, 140, 95, 60, 35, 20])[n])) as created,
         (array[6, 9, 5, 7, 11, 6, 8, 5, 7, 9, 6, 4])[n] as mins,
         (array['robot','human','robot','robot','human','robot','robot','human','robot','robot','human','robot'])[n]::public.runner_type as runner
  from generate_series(1, 12) n
  join lateral (select * from public.stays where guest_last_name = 'Demo guest' order by id offset (n % 6) limit 1) s on true
), inserted as (
  insert into public.requests (hotel_id, stay_id, room_id, status, assigned_runner_type, assigned_robot_id, client_request_id,
                               created_at, accepted_at, loading_at, en_route_at, arrived_at, delivered_at, updated_at)
  select b.hotel_id, b.stay_id, b.room_id, 'delivered', b.runner,
         case when b.runner = 'robot' then (case when b.n % 2 = 0 then 'aaaaaaaa-0000-4000-8000-0000000000e1' else 'aaaaaaaa-0000-4000-8000-0000000000e2' end)::uuid end,
         gen_random_uuid(),
         b.created, b.created + interval '1 minute', b.created + interval '2 minutes', b.created + interval '3 minutes',
         case when b.runner = 'robot' then b.created + make_interval(mins => b.mins - 1) end,
         b.created + make_interval(mins => b.mins), b.created + make_interval(mins => b.mins)
  from base b
  returning id, hotel_id, created_at
)
insert into public.request_items (hotel_id, request_id, catalog_item_id, item_name, unit_price_minor, quantity)
select i.hotel_id, i.id, ci.id, ci.name, ci.price_minor, 1 + (extract(minute from i.created_at)::int % 2)
from inserted i
join lateral (select * from public.catalog_items c where c.hotel_id = i.hotel_id
              order by md5(i.id::text || c.id::text) limit 1) ci on true;

set session_replication_role = default;
