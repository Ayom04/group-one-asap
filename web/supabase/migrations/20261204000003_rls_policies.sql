-- Row-Level Security. Every public table has RLS enabled (a test asserts it).
--
--   authenticated  -> staff / hotel admins / platform admins (Supabase Auth)
--   anon + guest claims -> a guest bound to one live stay
--   service_role   -> trusted server code only (bypasses RLS)
--
-- Helper arrays are wrapped in (select ...) so Postgres evaluates them once
-- per statement rather than per row.

do $$
declare t text;
begin
  foreach t in array array[
    'hotels', 'memberships', 'floors', 'zones', 'rooms', 'stays',
    'catalog_categories', 'catalog_items', 'robots', 'robot_credentials',
    'requests', 'request_items', 'request_secrets', 'robot_events', 'alerts', 'audit_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- hotels
create policy hotels_staff_read on public.hotels for select to authenticated
  using (id = any ((select app.staff_hotel_ids())::uuid[]));
create policy hotels_admin_update on public.hotels for update to authenticated
  using (id = any ((select app.admin_hotel_ids())::uuid[]))
  with check (id = any ((select app.admin_hotel_ids())::uuid[]));
create policy hotels_platform_insert on public.hotels for insert to authenticated
  with check ((select app.is_platform_admin()));
create policy hotels_platform_delete on public.hotels for delete to authenticated
  using ((select app.is_platform_admin()));
create policy hotels_guest_read on public.hotels for select to anon
  using (id = (select app.guest_hotel_id()));

-- ---------------------------------------------------------------- memberships
create policy memberships_staff_read on public.memberships for select to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy memberships_admin_insert on public.memberships for insert to authenticated
  with check (hotel_id = any ((select app.admin_hotel_ids())::uuid[]));
create policy memberships_admin_update on public.memberships for update to authenticated
  using (hotel_id = any ((select app.admin_hotel_ids())::uuid[]))
  with check (hotel_id = any ((select app.admin_hotel_ids())::uuid[]));
create policy memberships_admin_delete on public.memberships for delete to authenticated
  using (hotel_id = any ((select app.admin_hotel_ids())::uuid[]) and user_id <> (select auth.uid()));

-- ---------------------------------------------------------------- layout + catalog (staff read, admin write)
do $$
declare t text;
begin
  foreach t in array array['floors', 'zones', 'rooms', 'catalog_categories', 'catalog_items'] loop
    execute format($f$
      create policy %1$s_staff_read on public.%1$I for select to authenticated
        using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
      create policy %1$s_admin_insert on public.%1$I for insert to authenticated
        with check (hotel_id = any ((select app.admin_hotel_ids())::uuid[]));
      create policy %1$s_admin_update on public.%1$I for update to authenticated
        using (hotel_id = any ((select app.admin_hotel_ids())::uuid[]))
        with check (hotel_id = any ((select app.admin_hotel_ids())::uuid[]));
      create policy %1$s_admin_delete on public.%1$I for delete to authenticated
        using (hotel_id = any ((select app.admin_hotel_ids())::uuid[]));
    $f$, t);
  end loop;
end $$;

create policy rooms_guest_read on public.rooms for select to anon
  using (id = (select app.guest_room_id()));
create policy catalog_categories_guest_read on public.catalog_categories for select to anon
  using (hotel_id = (select app.guest_hotel_id()) and active);
create policy catalog_items_guest_read on public.catalog_items for select to anon
  using (hotel_id = (select app.guest_hotel_id()) and active);

-- ---------------------------------------------------------------- stays (front desk)
-- Guests never read stays directly: the row carries the token and PIN hashes.
create policy stays_staff_read on public.stays for select to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy stays_staff_insert on public.stays for insert to authenticated
  with check (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy stays_staff_update on public.stays for update to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]))
  with check (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));

-- ---------------------------------------------------------------- requests
create policy requests_staff_read on public.requests for select to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
-- Staff may log a request on a guest's behalf (e.g. a phone call).
create policy requests_staff_insert on public.requests for insert to authenticated
  with check (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy requests_staff_update on public.requests for update to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]))
  with check (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy requests_guest_read on public.requests for select to anon
  using (stay_id = (select app.guest_stay_id()));

create policy request_items_staff_read on public.request_items for select to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy request_items_staff_insert on public.request_items for insert to authenticated
  with check (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy request_items_guest_read on public.request_items for select to anon
  using (exists (select 1 from public.requests r
                 where r.id = request_id and r.stay_id = (select app.guest_stay_id())));

create policy request_secrets_staff_read on public.request_secrets for select to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy request_secrets_guest_read on public.request_secrets for select to anon
  using (exists (select 1 from public.requests r
                 where r.id = request_id and r.status = 'arrived'
                   and r.stay_id = (select app.guest_stay_id())));

-- ---------------------------------------------------------------- robots
create policy robots_staff_read on public.robots for select to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy robots_admin_insert on public.robots for insert to authenticated
  with check (hotel_id = any ((select app.admin_hotel_ids())::uuid[]));
create policy robots_admin_update on public.robots for update to authenticated
  using (hotel_id = any ((select app.admin_hotel_ids())::uuid[]))
  with check (hotel_id = any ((select app.admin_hotel_ids())::uuid[]));
create policy robots_admin_delete on public.robots for delete to authenticated
  using (hotel_id = any ((select app.admin_hotel_ids())::uuid[]));
-- robot_credentials: intentionally no policies. Service role only.

create policy robot_events_staff_read on public.robot_events for select to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));

create policy alerts_staff_read on public.alerts for select to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));
create policy alerts_staff_update on public.alerts for update to authenticated
  using (hotel_id = any ((select app.staff_hotel_ids())::uuid[]))
  with check (hotel_id = any ((select app.staff_hotel_ids())::uuid[]));

create policy audit_log_admin_read on public.audit_log for select to authenticated
  using (hotel_id = any ((select app.admin_hotel_ids())::uuid[]));

-- ================================================================ grants
-- Supabase grants broad table privileges to anon/authenticated by default.
-- Narrow them: RLS is the main guard, grants are the second.
revoke all on all tables in schema public from anon, authenticated;

grant select on public.hotels, public.rooms, public.catalog_categories, public.catalog_items,
                public.requests, public.request_items, public.request_secrets
  to anon;

grant select, insert, update, delete on public.hotels, public.memberships, public.floors, public.zones,
  public.rooms, public.catalog_categories, public.catalog_items, public.robots to authenticated;
grant select, insert, update on public.stays, public.requests to authenticated;
grant select, insert on public.request_items to authenticated;
grant select on public.request_secrets, public.robot_events, public.audit_log to authenticated;
grant select, update on public.alerts to authenticated;
-- Staff cannot read hash columns on stays.
revoke select on public.stays from authenticated;
grant select (id, hotel_id, room_id, guest_last_name, starts_at, ends_at, status, access_version,
              failed_attempts, locked_until, created_by, checked_out_at, created_at, updated_at)
  on public.stays to authenticated;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;

-- ================================================================ RPCs
-- Staff toggles their own on-duty flag without needing membership write access.
create function public.set_on_duty(p_hotel_id uuid, p_on_duty boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.memberships set on_duty = p_on_duty
   where hotel_id = p_hotel_id and user_id = auth.uid();
  if not found then
    raise exception 'not a member of this hotel' using errcode = 'HR403';
  end if;
end $$;

-- Guest places a request. Idempotent on p_client_request_id. Prices and
-- names are snapshotted from the catalog, never trusted from the client.
create function public.guest_place_request(
  p_client_request_id uuid, p_items jsonb, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_stay   public.stays;
  v_id     uuid;
  v_lines  jsonb;
  v_count  integer;
  v_valid  integer;
begin
  select * into v_stay from public.stays s where s.id = app.guest_stay_id();
  if v_stay.id is null then
    raise exception 'guest session is not valid' using errcode = 'HR401';
  end if;
  if p_client_request_id is null or p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid request' using errcode = 'HR422';
  end if;

  select r.id into v_id from public.requests r
   where r.stay_id = v_stay.id and r.client_request_id = p_client_request_id;
  if v_id is not null then
    return v_id;
  end if;

  if p_note is not null and char_length(p_note) > 280 then
    raise exception 'note too long' using errcode = 'HR422';
  end if;

  -- Merge duplicate lines; any malformed element rejects the whole request.
  begin
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'q', x.q)), '[]'::jsonb) into v_lines
      from (select (e ->> 'catalog_item_id')::uuid as id, sum((e ->> 'quantity')::integer) as q
              from jsonb_array_elements(p_items) e group by 1) x;
  exception when others then
    raise exception 'invalid items' using errcode = 'HR422';
  end;

  v_count := jsonb_array_length(v_lines);
  select count(*) into v_valid
    from jsonb_to_recordset(v_lines) as l(id uuid, q integer)
    join public.catalog_items ci on ci.id = l.id
    join public.catalog_categories cc on cc.id = ci.category_id
   where ci.hotel_id = v_stay.hotel_id and ci.active and cc.active
     and l.q between 1 and ci.max_quantity;
  if v_count = 0 or v_count > 20 or v_valid <> v_count then
    raise exception 'one or more items are unavailable or over the limit' using errcode = 'HR422';
  end if;

  insert into public.requests (hotel_id, stay_id, room_id, client_request_id, note)
  values (v_stay.hotel_id, v_stay.id, v_stay.room_id, p_client_request_id, nullif(trim(p_note), ''))
  returning id into v_id;

  insert into public.request_items (hotel_id, request_id, catalog_item_id, item_name, unit_price_minor, quantity)
  select v_stay.hotel_id, v_id, ci.id, ci.name, ci.price_minor, l.q
    from jsonb_to_recordset(v_lines) as l(id uuid, q integer)
    join public.catalog_items ci on ci.id = l.id;

  return v_id;
end $$;

-- Guest may cancel only before staff accept.
create function public.guest_cancel_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if app.guest_stay_id() is null then
    raise exception 'guest session is not valid' using errcode = 'HR401';
  end if;
  update public.requests set status = 'cancelled', cancel_reason = 'Cancelled by guest'
   where id = p_request_id and stay_id = app.guest_stay_id() and status = 'new';
  if not found then
    raise exception 'this request can no longer be cancelled' using errcode = 'HR409';
  end if;
end $$;

revoke execute on function public.set_on_duty(uuid, boolean) from public, anon;
revoke execute on function public.guest_place_request(uuid, jsonb, text) from public, authenticated;
revoke execute on function public.guest_cancel_request(uuid) from public, authenticated;
grant execute on function public.set_on_duty(uuid, boolean) to authenticated;
grant execute on function public.guest_place_request(uuid, jsonb, text) to anon;
grant execute on function public.guest_cancel_request(uuid) to anon;

-- ================================================================ realtime
-- Realtime applies the same RLS policies per subscriber.
alter publication supabase_realtime add table
  public.requests, public.request_secrets, public.robots, public.alerts;
