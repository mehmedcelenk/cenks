-- Prevent non-members (e.g. newly created fake accounts) from joining organization classrooms.
BEGIN;

CREATE OR REPLACE FUNCTION public.join_room(
  p_room_id uuid DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_connection_id uuid DEFAULT NULL,
  p_visible boolean DEFAULT true
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_key text;
  v_room public.classroom_rooms;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_connection_id IS NULL OR p_visible IS NULL THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
  IF p_room_id IS NULL AND btrim(coalesce(p_name, '')) = '' THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
  PERFORM classroom_private.assert_connection_slot(v_uid, p_connection_id);
  PERFORM classroom_private.close_abandoned_rooms();
  IF p_room_id IS NOT NULL THEN
    SELECT * INTO v_room FROM public.classroom_rooms WHERE id = p_room_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'ROOM_NOT_FOUND'; END IF;
    IF v_room.closed_at IS NOT NULL THEN RAISE EXCEPTION 'ROOM_CLOSED'; END IF;
  ELSE
    v_name := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
    IF char_length(v_name) NOT BETWEEN 1 AND 24 THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
    v_key := lower(translate(v_name, 'Iİ', 'ıi'));
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key, 2));
    SELECT * INTO v_room FROM public.classroom_rooms WHERE name_key = v_key AND closed_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'ROOM_NOT_FOUND'; END IF;
  END IF;
  IF v_room.organization_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.organization_id = v_room.organization_id
      AND om.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'ORG_MEMBER_REQUIRED';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_room.id::text, 1));
  RETURN classroom_private.upsert_member(v_room, v_uid, p_connection_id, p_visible);
END;
$$;

COMMIT;
