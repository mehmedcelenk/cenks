-- 1. Allow any institutional staff (teacher/owner) or room host to kick students from any open room.
-- 2. Persist AI points in user_progress so points survive sign-out, updates, and device switches.
BEGIN;

ALTER TABLE public.user_progress
  ADD COLUMN IF NOT EXISTS ai_points integer NOT NULL DEFAULT 100 CHECK (ai_points >= 0);

CREATE OR REPLACE FUNCTION public.kick_room_member(p_room_id uuid, p_target_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); v_name text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_room_id IS NULL OR p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'INVALID_INPUT';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_room_id::text, 1));
  IF NOT EXISTS (SELECT 1 FROM public.classroom_rooms WHERE id = p_room_id AND closed_at IS NULL) THEN
    RAISE EXCEPTION 'ROOM_CLOSED';
  END IF;
  IF NOT (
    classroom_private.is_room_host(p_room_id, v_uid)
    OR classroom_private.is_org_staff(v_uid, NULL)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  UPDATE public.classroom_members
  SET online = false, left_at = clock_timestamp()
  WHERE room_id = p_room_id AND user_id = p_target_user_id AND left_at IS NULL
  RETURNING name INTO v_name;
  IF FOUND THEN
    INSERT INTO public.classroom_events(room_id, user_id, name, kind)
    VALUES(p_room_id, p_target_user_id, v_name, 'LEAVE');
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.kick_room_member(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kick_room_member(uuid, uuid) TO authenticated, service_role;

COMMIT;
