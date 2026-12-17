BEGIN;

CREATE OR REPLACE FUNCTION public.reset_room_member_answers(p_room_id uuid, p_target_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_room_id IS NULL OR p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'INVALID_INPUT';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_room_id::text, 1));
  IF NOT classroom_private.is_room_host(p_room_id, v_uid) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  PERFORM 1 FROM public.classroom_rooms WHERE id = p_room_id AND closed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ROOM_CLOSED'; END IF;
  IF classroom_private.is_room_host(p_room_id, p_target_user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  UPDATE public.classroom_members
  SET answers = '{}'::jsonb, choice_map = '{}'::jsonb
  WHERE room_id = p_room_id AND user_id = p_target_user_id AND NOT is_host;
  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBER_NOT_FOUND'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.reset_room_member_answers(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_room_member_answers(uuid, uuid) TO authenticated;
COMMIT;
