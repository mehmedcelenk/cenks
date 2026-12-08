-- Fix verified Supabase RPC bugs & consistency gaps:
-- 1. start_organization_room: supply required name_key, close abandoned rooms, check plan_expires_at.
-- 2. get_active_organization_room: close abandoned rooms, require active institutional plan.
-- 3. list_open_rooms: hide organization-scoped rooms from non-members.
-- 4. save_question_drawing: drop conflicting 2-arg overload (PGRST203), check plan_expires_at, enforce payload caps.
-- 5. get_question_drawings + get_question_drawing_audio: return has_audio in list and lazy-load audio per question.
-- 6. add_organization_member_by_username: require active institutional plan and protect last owner from self-demotion.
BEGIN;

-- 1. start_organization_room (name_key NOT NULL + unique + active plan)
CREATE OR REPLACE FUNCTION public.start_organization_room(p_room_name text, p_user_name text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, classroom_private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_role text;
  v_room_id uuid;
  v_clean_name text := left(regexp_replace(btrim(coalesce(p_room_name, '')), '\s+', ' ', 'g'), 24);
  v_key text;
  v_existing public.classroom_rooms;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;

  SELECT om.organization_id, om.role INTO v_org_id, v_role
  FROM public.organization_members om
  JOIN public.organizations o ON o.id = om.organization_id
  WHERE om.user_id = v_uid
    AND om.role IN ('owner', 'teacher')
    AND o.plan = 'institutional'
    AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
  LIMIT 1;
  IF v_org_id IS NULL THEN RAISE EXCEPTION 'ORG_STAFF_REQUIRED'; END IF;

  PERFORM classroom_private.close_abandoned_rooms();

  IF v_clean_name = '' THEN v_clean_name := 'Kurum Sınıfı'; END IF;
  v_key := lower(translate(v_clean_name, 'Iİ', 'ıi'));
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key, 2));

  UPDATE public.classroom_rooms
  SET auto_join_org = false
  WHERE organization_id = v_org_id AND auto_join_org = true AND closed_at IS NULL;

  SELECT * INTO v_existing
  FROM public.classroom_rooms
  WHERE name_key = v_key AND closed_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.organization_id = v_org_id THEN
      UPDATE public.classroom_rooms SET auto_join_org = true WHERE id = v_existing.id;
      RETURN jsonb_build_object('roomId', v_existing.id, 'roomName', v_existing.name);
    END IF;
    v_clean_name := left(v_clean_name, 19) || ' ' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
    v_key := lower(translate(v_clean_name, 'Iİ', 'ıi'));
  END IF;

  INSERT INTO public.classroom_rooms (name, name_key, host_id, organization_id, auto_join_org)
  VALUES (v_clean_name, v_key, v_uid, v_org_id, true)
  RETURNING id INTO v_room_id;

  RETURN jsonb_build_object('roomId', v_room_id, 'roomName', v_clean_name);
END;
$$;

-- 2. get_active_organization_room (close abandoned rooms + active plan check)
CREATE OR REPLACE FUNCTION public.get_active_organization_room()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, classroom_private
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_room record;
BEGIN
  IF v_uid IS NULL THEN RETURN NULL; END IF;

  SELECT om.organization_id INTO v_org_id
  FROM public.organization_members om
  JOIN public.organizations o ON o.id = om.organization_id
  WHERE om.user_id = v_uid
    AND o.plan = 'institutional'
    AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
  LIMIT 1;
  IF v_org_id IS NULL THEN RETURN NULL; END IF;

  PERFORM classroom_private.close_abandoned_rooms();

  SELECT id, name INTO v_room
  FROM public.classroom_rooms
  WHERE organization_id = v_org_id AND auto_join_org = true AND closed_at IS NULL
  ORDER BY created_at DESC LIMIT 1;
  IF v_room.id IS NULL THEN RETURN NULL; END IF;

  RETURN jsonb_build_object('roomId', v_room.id, 'roomName', v_room.name);
END;
$$;

-- 3. list_open_rooms (isolate org-scoped rooms from outsiders)
CREATE OR REPLACE FUNCTION public.list_open_rooms()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_rooms jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  PERFORM classroom_private.close_abandoned_rooms();

  SELECT om.organization_id INTO v_org_id
  FROM public.organization_members om
  WHERE om.user_id = v_uid
  LIMIT 1;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'roomId', r.id,
    'roomName', r.name,
    'participantCount', (
      SELECT count(*) FROM public.classroom_members m
      WHERE m.room_id = r.id
        AND m.left_at IS NULL
        AND m.last_seen_at >= clock_timestamp() - interval '20 seconds'
    ),
    'createdAt', extract(epoch FROM r.created_at) * 1000
  ) ORDER BY r.created_at DESC, r.id), '[]'::jsonb)
  INTO v_rooms
  FROM public.classroom_rooms r
  WHERE r.closed_at IS NULL
    AND (r.organization_id IS NULL OR r.organization_id = v_org_id);
  RETURN v_rooms;
END;
$$;

-- 4 & 5. Question drawings: drop conflicting overload, enforce expiry & payload limits, lazy-load audio
DROP FUNCTION IF EXISTS public.save_question_drawing(integer, jsonb);
DROP FUNCTION IF EXISTS public.list_question_drawings();
DROP FUNCTION IF EXISTS public.get_question_drawings(integer[]);

CREATE OR REPLACE FUNCTION public.save_question_drawing(
  p_question_id integer,
  p_strokes jsonb,
  p_audio_data text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_strokes jsonb := coalesce(p_strokes, '[]'::jsonb);
  v_audio text := nullif(btrim(coalesce(p_audio_data, '')), '');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_question_id IS NULL OR p_question_id <= 0 OR jsonb_typeof(v_strokes) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_INPUT';
  END IF;
  IF octet_length(v_strokes::text) > 524288 OR (v_audio IS NOT NULL AND octet_length(v_audio) > 3145728) THEN
    RAISE EXCEPTION 'PAYLOAD_TOO_LARGE';
  END IF;

  SELECT om.organization_id INTO v_org_id
  FROM public.organization_members om
  JOIN public.organizations o ON o.id = om.organization_id
  WHERE om.user_id = v_uid
    AND om.role IN ('owner', 'teacher')
    AND o.plan = 'institutional'
    AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
  LIMIT 1;
  IF v_org_id IS NULL THEN RETURN false; END IF;

  IF jsonb_array_length(v_strokes) = 0 AND v_audio IS NULL THEN
    DELETE FROM public.question_drawings
    WHERE organization_id = v_org_id AND question_id = p_question_id;
    RETURN true;
  END IF;

  INSERT INTO public.question_drawings (organization_id, question_id, author_id, strokes, audio_data, updated_at)
  VALUES (v_org_id, p_question_id, v_uid, v_strokes, v_audio, now())
  ON CONFLICT (organization_id, question_id) DO UPDATE
  SET author_id = v_uid, strokes = EXCLUDED.strokes, audio_data = EXCLUDED.audio_data, updated_at = now();
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_question_drawings(p_question_ids integer[] DEFAULT NULL)
RETURNS TABLE(question_id integer, strokes jsonb, has_audio boolean, updated_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  SELECT om.organization_id INTO v_org_id
  FROM public.organization_members om
  JOIN public.organizations o ON o.id = om.organization_id
  WHERE om.user_id = v_uid
    AND o.plan = 'institutional'
    AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
  LIMIT 1;
  IF v_org_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT qd.question_id, qd.strokes, (qd.audio_data IS NOT NULL AND length(qd.audio_data) > 0) AS has_audio, qd.updated_at
  FROM public.question_drawings qd
  WHERE qd.organization_id = v_org_id
    AND (p_question_ids IS NULL OR qd.question_id = ANY(p_question_ids));
END;
$$;

CREATE OR REPLACE FUNCTION public.get_question_drawing_audio(p_question_id integer)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_audio text;
BEGIN
  IF v_uid IS NULL OR p_question_id IS NULL OR p_question_id <= 0 THEN RETURN NULL; END IF;
  SELECT om.organization_id INTO v_org_id
  FROM public.organization_members om
  JOIN public.organizations o ON o.id = om.organization_id
  WHERE om.user_id = v_uid
    AND o.plan = 'institutional'
    AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
  LIMIT 1;
  IF v_org_id IS NULL THEN RETURN NULL; END IF;

  SELECT qd.audio_data INTO v_audio
  FROM public.question_drawings qd
  WHERE qd.organization_id = v_org_id AND qd.question_id = p_question_id
  LIMIT 1;
  RETURN v_audio;
END;
$$;

-- 6. add_organization_member_by_username: enforce active plan + protect last owner
CREATE OR REPLACE FUNCTION public.add_organization_member_by_username(
  p_username text,
  p_role text DEFAULT 'student'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_clean text;
  v_target_uid uuid;
  v_existing_org uuid;
  v_existing_role text;
  v_owner_count integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_role NOT IN ('student', 'teacher', 'owner') THEN RAISE EXCEPTION 'INVALID_ROLE'; END IF;

  SELECT m.organization_id INTO v_org_id
  FROM public.organization_members m
  JOIN public.organizations o ON o.id = m.organization_id
  WHERE m.user_id = v_uid
    AND m.role = 'owner'
    AND o.plan = 'institutional'
    AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
  LIMIT 1;
  IF v_org_id IS NULL THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;

  v_clean := lower(btrim(ltrim(coalesce(p_username, ''), '@')));
  IF v_clean = '' OR char_length(v_clean) < 2 OR char_length(v_clean) > 32 THEN
    RAISE EXCEPTION 'INVALID_USERNAME';
  END IF;

  SELECT up.id INTO v_target_uid
  FROM public.user_profiles up
  WHERE lower(up.username) = v_clean
  LIMIT 1;
  IF v_target_uid IS NULL THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;

  SELECT m.organization_id, m.role INTO v_existing_org, v_existing_role
  FROM public.organization_members m
  WHERE m.user_id = v_target_uid
  LIMIT 1;

  IF v_existing_org IS NOT NULL AND v_existing_org <> v_org_id THEN
    RAISE EXCEPTION 'ALREADY_IN_OTHER_ORG';
  END IF;

  IF v_existing_org = v_org_id AND v_existing_role = 'owner' AND p_role <> 'owner' THEN
    SELECT count(*) INTO v_owner_count
    FROM public.organization_members
    WHERE organization_id = v_org_id AND role = 'owner';
    IF v_owner_count <= 1 THEN
      RAISE EXCEPTION 'LAST_OWNER_REQUIRED';
    END IF;
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role)
  VALUES (v_org_id, v_target_uid, p_role)
  ON CONFLICT (user_id) DO UPDATE
  SET role = EXCLUDED.role;

  RETURN jsonb_build_object('userId', v_target_uid, 'role', p_role);
END;
$$;

REVOKE ALL ON FUNCTION
  public.start_organization_room(text, text),
  public.get_active_organization_room(),
  public.list_open_rooms(),
  public.save_question_drawing(integer, jsonb, text),
  public.get_question_drawings(integer[]),
  public.get_question_drawing_audio(integer),
  public.add_organization_member_by_username(text, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.start_organization_room(text, text),
  public.get_active_organization_room(),
  public.list_open_rooms(),
  public.save_question_drawing(integer, jsonb, text),
  public.get_question_drawings(integer[]),
  public.get_question_drawing_audio(integer),
  public.add_organization_member_by_username(text, text)
TO authenticated;

COMMIT;
