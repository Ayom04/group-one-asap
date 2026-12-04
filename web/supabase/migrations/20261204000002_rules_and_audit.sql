-- Identity helpers, business rules enforced in the database, and audit trail.
--
-- Custom SQLSTATEs (class HR) so the app can map errors without parsing text:
--   HR401 guest session invalid      HR403 forbidden / append-only
--   HR409 invalid state transition   HR422 invalid input
--   HR429 rate limited

-- ================================================================ identity
-- Staff/admin identity comes from Supabase Auth (auth.uid()).
-- Guest identity comes from a short-lived JWT minted by our server with
-- claims { role: 'anon', app_role: 'guest', stay_id, access_version }.
-- Every guest helper re-validates the stay row, so checkout or an access
-- reset takes effect immediately even if the JWT has not expired.

create function app.is_platform_admin() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'platform_admin')::boolean, false)
$$;

-- Hotels the current user may operate (staff + admins; every hotel for platform admins).
create function app.staff_hotel_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case
    when app.is_platform_admin() then coalesce((select array_agg(h.id) from public.hotels h), '{}')
    else coalesce((select array_agg(m.hotel_id) from public.memberships m where m.user_id = auth.uid()), '{}')
  end
$$;

-- Hotels the current user administers.
create function app.admin_hotel_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case
    when app.is_platform_admin() then coalesce((select array_agg(h.id) from public.hotels h), '{}')
    else coalesce((select array_agg(m.hotel_id) from public.memberships m
                   where m.user_id = auth.uid() and m.role = 'hotel_admin'), '{}')
  end
$$;

create function app.guest_stay_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id
  from public.stays s
  where auth.jwt() ->> 'app_role' = 'guest'
    and (auth.jwt() ->> 'stay_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and s.id = (auth.jwt() ->> 'stay_id')::uuid
    and s.access_version::text = coalesce(auth.jwt() ->> 'access_version', '')
    and s.status = 'active'
    and now() >= s.starts_at
    and now() <  s.ends_at
$$;

create function app.guest_hotel_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.hotel_id from public.stays s where s.id = app.guest_stay_id()
$$;

create function app.guest_room_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.room_id from public.stays s where s.id = app.guest_stay_id()
$$;

-- ================================================================ audit
create function app.write_audit(
  p_hotel_id uuid, p_action text, p_entity text, p_entity_id text, p_data jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_type  public.actor_type;
  v_id    text;
  v_claims jsonb := coalesce(auth.jwt(), '{}'::jsonb);
begin
  if v_claims ->> 'app_role' = 'guest' then
    v_type := 'guest';  v_id := v_claims ->> 'stay_id';
  elsif v_claims ->> 'app_role' = 'robot' then
    v_type := 'robot';  v_id := v_claims ->> 'robot_id';
  elsif auth.uid() is not null then
    v_type := 'user';   v_id := auth.uid()::text;
  else
    v_type := 'system'; v_id := current_user::text;
  end if;

  insert into public.audit_log (hotel_id, actor_type, actor_id, action, entity, entity_id, data)
  values (p_hotel_id, v_type, v_id, p_action, p_entity, p_entity_id, coalesce(p_data, '{}'::jsonb));
end $$;

-- ================================================================ append-only
-- robot_events and audit_log can only grow. Offboarding a hotel (a cascade
-- delete) is allowed only when a privileged session sets app.allow_purge.
create function app.forbid_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('app.allow_purge', true) = 'on' then
    return old;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'HR403';
end $$;

create trigger robot_events_append_only before update or delete on public.robot_events
  for each row execute function app.forbid_mutation();
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function app.forbid_mutation();

-- ================================================================ stays
create function app.stays_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.hotel_id <> old.hotel_id or new.room_id <> old.room_id or new.token_hash <> old.token_hash then
      raise exception 'stay hotel, room and token cannot change' using errcode = 'HR422';
    end if;
    if old.status <> 'active' and new.status = 'active' then
      raise exception 'a closed stay cannot be reopened' using errcode = 'HR409';
    end if;
    if new.status = 'checked_out' and old.status <> 'checked_out' then
      new.checked_out_at := now();
      -- Kill outstanding guest sessions.
      new.access_version := old.access_version + 1;
    end if;
  end if;
  return new;
end $$;
create trigger stays_guard before update on public.stays
  for each row execute function app.stays_guard();

create function app.stays_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app.write_audit(new.hotel_id, 'stay.created', 'stay', new.id::text,
      jsonb_build_object('room_id', new.room_id, 'starts_at', new.starts_at, 'ends_at', new.ends_at));
  elsif new.status <> old.status then
    perform app.write_audit(new.hotel_id, 'stay.' || new.status::text, 'stay', new.id::text,
      jsonb_build_object('from', old.status, 'to', new.status));
  elsif new.access_version <> old.access_version then
    perform app.write_audit(new.hotel_id, 'stay.access_reset', 'stay', new.id::text, '{}'::jsonb);
  end if;
  return null;
end $$;
create trigger stays_audit after insert or update on public.stays
  for each row execute function app.stays_audit();

-- ================================================================ requests
create function app.request_transition_allowed(
  p_from public.request_status, p_to public.request_status, p_runner public.runner_type
) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when p_to = 'cancelled'  then p_from not in ('delivered', 'cancelled')
    when p_from = 'new'      then p_to = 'accepted'
    when p_from = 'accepted' then p_to = 'loading'
    when p_from = 'loading'  then p_to = 'en_route'
    -- A human runner may hand over directly; a robot must report arrival first.
    when p_from = 'en_route' then p_to = 'arrived' or (p_to = 'delivered' and p_runner = 'human')
    when p_from = 'arrived'  then p_to = 'delivered'
    else false
  end
$$;

-- Insert: stay must be live and match the room; per-room and per-stay limits.
create function app.requests_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_stay  public.stays;
  v_hotel public.hotels;
  v_open  integer;
  v_hour  integer;
begin
  -- Serialise concurrent inserts for the same room so limits cannot be raced.
  perform 1 from public.rooms r where r.id = new.room_id for update;

  select * into v_stay from public.stays s where s.id = new.stay_id;
  if v_stay.id is null or v_stay.status <> 'active'
     or now() < v_stay.starts_at or now() >= v_stay.ends_at then
    raise exception 'stay is not active' using errcode = 'HR401';
  end if;
  if v_stay.room_id <> new.room_id then
    raise exception 'request room does not match the stay' using errcode = 'HR422';
  end if;

  select * into v_hotel from public.hotels h where h.id = new.hotel_id;

  select count(*) into v_open from public.requests r
   where r.room_id = new.room_id and r.status not in ('delivered', 'cancelled');
  if v_open >= v_hotel.max_open_requests_per_room then
    raise exception 'rate_limit_room_open' using errcode = 'HR429',
      detail = format('A room can have at most %s open requests.', v_hotel.max_open_requests_per_room);
  end if;

  select count(*) into v_hour from public.requests r
   where r.stay_id = new.stay_id and r.created_at > now() - interval '1 hour';
  if v_hour >= v_hotel.max_requests_per_hour then
    raise exception 'rate_limit_stay_hourly' using errcode = 'HR429',
      detail = format('A stay can place at most %s requests per hour.', v_hotel.max_requests_per_hour);
  end if;

  -- New requests always start clean, whatever the client sent.
  new.status := 'new';
  new.created_at := now();
  new.accepted_at := null; new.loading_at := null; new.en_route_at := null;
  new.arrived_at := null;  new.delivered_at := null; new.cancelled_at := null;
  return new;
end $$;
create trigger requests_before_insert before insert on public.requests
  for each row execute function app.requests_before_insert();

-- Update: immutable identity, legal transitions, server-stamped timestamps,
-- robot eligibility.
create function app.requests_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_robot public.robots;
begin
  if new.hotel_id <> old.hotel_id or new.stay_id <> old.stay_id or new.room_id <> old.room_id
     or new.client_request_id <> old.client_request_id or new.created_at <> old.created_at then
    raise exception 'request identity cannot change' using errcode = 'HR422';
  end if;

  -- Timestamps are owned by this trigger.
  new.accepted_at := old.accepted_at; new.loading_at := old.loading_at;
  new.en_route_at := old.en_route_at; new.arrived_at := old.arrived_at;
  new.delivered_at := old.delivered_at; new.cancelled_at := old.cancelled_at;

  if (new.assigned_runner_type is distinct from old.assigned_runner_type
      or new.assigned_robot_id is distinct from old.assigned_robot_id)
     and old.status not in ('new', 'accepted', 'loading') then
    raise exception 'runner cannot change once dispatched' using errcode = 'HR409';
  end if;

  if new.assigned_robot_id is not null and new.assigned_robot_id is distinct from old.assigned_robot_id then
    select * into v_robot from public.robots r where r.id = new.assigned_robot_id;
    if not v_robot.active or v_robot.locked or v_robot.theft_state <> 'normal' then
      raise exception 'robot is not available' using errcode = 'HR409';
    end if;
  end if;

  if new.status <> old.status then
    if not app.request_transition_allowed(old.status, new.status, new.assigned_runner_type) then
      raise exception 'invalid status transition % -> %', old.status, new.status using errcode = 'HR409';
    end if;
    if new.status in ('loading', 'en_route', 'arrived', 'delivered') and new.assigned_runner_type is null then
      raise exception 'assign a runner first' using errcode = 'HR409';
    end if;
    case new.status
      when 'accepted'  then new.accepted_at  := now();
      when 'loading'   then new.loading_at   := now();
      when 'en_route'  then new.en_route_at  := now();
      when 'arrived'   then new.arrived_at   := now();
      when 'delivered' then new.delivered_at := now();
      when 'cancelled' then new.cancelled_at := now();
      else null;
    end case;
  end if;
  return new;
end $$;
create trigger requests_before_update before update on public.requests
  for each row execute function app.requests_before_update();

-- After update: compartment PIN lifecycle + audit.
create function app.requests_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_bytes bytea;
begin
  if tg_op = 'INSERT' then
    perform app.write_audit(new.hotel_id, 'request.created', 'request', new.id::text,
      jsonb_build_object('room_id', new.room_id, 'stay_id', new.stay_id));
    return null;
  end if;

  if new.status <> old.status then
    if new.status = 'en_route' and new.assigned_runner_type = 'robot' then
      v_bytes := extensions.gen_random_bytes(4);
      insert into public.request_secrets (request_id, hotel_id, compartment_pin)
      values (new.id, new.hotel_id,
              lpad(((('x' || encode(v_bytes, 'hex'))::bit(32)::bigint) % 10000)::text, 4, '0'))
      on conflict (request_id) do nothing;
    elsif new.status in ('delivered', 'cancelled') then
      delete from public.request_secrets where request_id = new.id;
    end if;

    perform app.write_audit(new.hotel_id, 'request.' || new.status::text, 'request', new.id::text,
      jsonb_build_object('from', old.status, 'to', new.status,
                         'runner', new.assigned_runner_type, 'robot_id', new.assigned_robot_id));
  end if;
  return null;
end $$;
create trigger requests_after_write after insert or update on public.requests
  for each row execute function app.requests_after_write();

-- ================================================================ robots + memberships audit
create function app.robots_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.theft_state <> old.theft_state then
    perform app.write_audit(new.hotel_id, 'robot.theft_' || new.theft_state::text, 'robot', new.id::text,
      jsonb_build_object('from', old.theft_state, 'to', new.theft_state, 'lat', new.lat, 'lng', new.lng));
  end if;
  if new.locked <> old.locked then
    perform app.write_audit(new.hotel_id, case when new.locked then 'robot.locked' else 'robot.unlocked' end,
      'robot', new.id::text, '{}'::jsonb);
  end if;
  return null;
end $$;
create trigger robots_audit after update on public.robots
  for each row execute function app.robots_audit();

create function app.memberships_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform app.write_audit(old.hotel_id, 'membership.removed', 'membership', old.user_id::text,
      jsonb_build_object('role', old.role));
    return null;
  elsif tg_op = 'INSERT' then
    perform app.write_audit(new.hotel_id, 'membership.added', 'membership', new.user_id::text,
      jsonb_build_object('role', new.role));
  elsif new.role <> old.role then
    perform app.write_audit(new.hotel_id, 'membership.role_changed', 'membership', new.user_id::text,
      jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  return null;
end $$;
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function app.memberships_audit();

-- Admins manage memberships, but nobody can change their own role (no
-- self-escalation, no locking yourself out).
create function app.memberships_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.hotel_id <> old.hotel_id or new.user_id <> old.user_id then
    raise exception 'membership hotel and user cannot change' using errcode = 'HR422';
  end if;
  if new.role <> old.role and old.user_id = auth.uid() and not app.is_platform_admin() then
    raise exception 'you cannot change your own role' using errcode = 'HR403';
  end if;
  return new;
end $$;
create trigger memberships_guard before update on public.memberships
  for each row execute function app.memberships_guard();
