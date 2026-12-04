-- Guest confirms they took their items out of the robot (arrived -> delivered).
create function public.guest_confirm_received(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if app.guest_stay_id() is null then
    raise exception 'guest session is not valid' using errcode = 'HR401';
  end if;
  update public.requests set status = 'delivered'
   where id = p_request_id and stay_id = app.guest_stay_id() and status = 'arrived';
  if not found then
    raise exception 'this request is not waiting at your door' using errcode = 'HR409';
  end if;
end $$;
revoke execute on function public.guest_confirm_received(uuid) from public, authenticated;
grant execute on function public.guest_confirm_received(uuid) to anon;

-- Front desk check-in: closes any previous active stay for the room, then
-- creates the new one. Hashes are computed by the server; the clear token and
-- PIN never reach the database.
create function public.front_desk_create_stay(
  p_room_id uuid, p_guest_last_name text, p_pin_hash text, p_token_hash text,
  p_starts_at timestamptz, p_ends_at timestamptz
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_hotel uuid;
  v_id    uuid;
begin
  select r.hotel_id into v_hotel from public.rooms r
   where r.id = p_room_id and r.active and r.hotel_id = any (app.staff_hotel_ids());
  if v_hotel is null then
    raise exception 'room not found' using errcode = 'HR403';
  end if;

  update public.stays set status = 'checked_out'
   where room_id = p_room_id and status = 'active';

  insert into public.stays (hotel_id, room_id, guest_last_name, pin_hash, token_hash, starts_at, ends_at, created_by)
  values (v_hotel, p_room_id, trim(p_guest_last_name), p_pin_hash, p_token_hash, p_starts_at, p_ends_at, auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.front_desk_create_stay(uuid, text, text, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.front_desk_create_stay(uuid, text, text, text, timestamptz, timestamptz) to authenticated;

-- Fleet panel shows the robot's current floor/zone names via joins; staff need
-- realtime on robots (already published) and robot_events for the alert feed.
alter publication supabase_realtime add table public.robot_events;
