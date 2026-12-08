-- Multi-device/multi-room support for institutional staff, profile icon avatars,
-- and automatic organization membership when joining an org room via QR (?oda=).
BEGIN;

-- 1. Profile icon avatar column + RPC
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS avatar_id text;

CREATE OR REPLACE FUNCTION public.update_my_avatar(p_avatar_id text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean text := lower(btrim(coalesce(p_avatar_id, '')));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF v_clean = '' THEN
    UPDATE public.user_profiles SET avatar_id = NULL, updated_at = now() WHERE id = v_uid;
    RETURN NULL;
  END IF;
  IF v_clean !~ '^[a-z0-9_-]{2,24}$' THEN
    RAISE EXCEPTION 'INVALID_AVATAR';
  END IF;
  INSERT INTO public.user_profiles (id, avatar_id, updated_at)
  VALUES (v_uid, v_clean, now())
  ON CONFLICT (id) DO UPDATE
  SET avatar_id = EXCLUDED.avatar_id, updated_at = now();
  RETURN v_clean;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_avatar(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_avatar(text) TO authenticated, service_role;

-- 2. Helper: is user active institutional staff (owner/teacher)?
CREATE OR REPLACE FUNCTION classroom_private.is_org_staff(p_uid uuid, p_org_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN public.organizations o ON o.id = om.organization_id
    WHERE om.user_id = p_uid
      AND om.role IN ('owner', 'teacher')
      AND o.plan = 'institutional'
      AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
      AND (p_org_id IS NULL OR om.organization_id = p_org_id)
  );
$$;

-- 3. is_room_host: creator OR explicit room co-host OR org owner/teacher of the room's org
CREATE OR REPLACE FUNCTION classroom_private.is_room_host(p_room_id uuid, p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.classroom_rooms r
    WHERE r.id = p_room_id AND (
      r.host_id = p_uid
      OR (r.organization_id IS NOT NULL AND classroom_private.is_org_staff(p_uid, r.organization_id))
    )
  ) OR EXISTS (
    SELECT 1 FROM public.classroom_members m
    WHERE m.room_id = p_room_id AND m.user_id = p_uid AND m.is_host = true AND m.left_at IS NULL
  );
$$;

-- 4. assert_connection_slot: allow institutional staff to run multiple rooms/devices simultaneously
CREATE OR REPLACE FUNCTION classroom_private.assert_connection_slot(p_uid uuid, p_connection_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM classroom_private.assert_client_current();
  IF classroom_private.is_org_staff(p_uid, NULL) THEN
    RETURN;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_uid::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.classroom_members m
    JOIN public.classroom_rooms r ON r.id = m.room_id
    WHERE m.user_id = p_uid AND m.left_at IS NULL AND r.closed_at IS NULL
      AND m.last_seen_at >= clock_timestamp() - interval '15 seconds'
      AND m.connection_id <> p_connection_id
  ) THEN
    RAISE EXCEPTION 'CONNECTION_ACTIVE';
  END IF;
END;
$$;

-- 5. upsert_member: do not kick institutional staff from their other open rooms; auto-grant is_host
CREATE OR REPLACE FUNCTION classroom_private.upsert_member(
  p_room public.classroom_rooms,
  p_uid uuid,
  p_connection_id uuid,
  p_visible boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_member public.classroom_members;
  v_old public.classroom_members;
  v_display text;
  v_is_staff boolean;
  v_member_host boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM public.classroom_rooms WHERE id = p_room.id AND closed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'ROOM_CLOSED';
  END IF;

  v_is_staff := classroom_private.is_org_staff(p_uid, NULL);
  v_member_host := (p_room.host_id = p_uid)
    OR (p_room.organization_id IS NOT NULL AND classroom_private.is_org_staff(p_uid, p_room.organization_id));

  IF NOT v_is_staff THEN
    FOR v_old IN UPDATE public.classroom_members SET left_at = clock_timestamp(), online = false
        WHERE user_id = p_uid AND room_id <> p_room.id AND left_at IS NULL RETURNING * LOOP
      INSERT INTO public.classroom_events(room_id, user_id, name, kind)
      VALUES(v_old.room_id, p_uid, v_old.name, 'LEAVE');
    END LOOP;
  END IF;

  PERFORM classroom_private.expire_members(p_room.id);
  SELECT * INTO v_member FROM public.classroom_members WHERE room_id = p_room.id AND user_id = p_uid;
  SELECT left(coalesce(nullif(p.display_name, ''), nullif(p.username, ''), 'Katılımcı'), 80)
    INTO v_display FROM public.user_profiles p WHERE p.id = p_uid;
  v_display := coalesce(v_display, 'Katılımcı');

  IF v_member.user_id IS NULL THEN
    INSERT INTO public.classroom_members(room_id, user_id, connection_id, name, visible, is_host)
      VALUES(p_room.id, p_uid, p_connection_id, v_display, p_visible, v_member_host);
    IF NOT v_member_host THEN
      INSERT INTO public.classroom_events(room_id, user_id, name, kind)
      VALUES(p_room.id, p_uid, v_display, 'JOIN');
    END IF;
  ELSE
    IF (v_member.left_at IS NOT NULL OR NOT v_member.online) AND NOT v_member_host THEN
      INSERT INTO public.classroom_events(room_id, user_id, name, kind)
        VALUES(p_room.id, p_uid, v_display, CASE WHEN v_member.left_at IS NOT NULL THEN 'JOIN' ELSE 'ONLINE' END);
    END IF;
    IF v_member.visible <> p_visible AND NOT v_member_host THEN
      INSERT INTO public.classroom_events(room_id, user_id, name, kind)
        VALUES(p_room.id, p_uid, v_display, CASE WHEN p_visible THEN 'RETURN' ELSE 'AWAY' END);
    END IF;
    UPDATE public.classroom_members
    SET connection_id = p_connection_id,
        name = v_display,
        visible = p_visible,
        online = true,
        is_host = (v_member.is_host OR v_member_host),
        left_at = NULL,
        last_seen_at = clock_timestamp(),
        last_sequence = CASE WHEN v_member_host THEN last_sequence WHEN connection_id = p_connection_id THEN last_sequence ELSE 0 END
    WHERE room_id = p_room.id AND user_id = p_uid;
  END IF;

  RETURN classroom_private.snapshot(p_room.id, p_uid);
END;
$$;

-- 6. snapshot: include avatarId for each member + use is_room_host
CREATE OR REPLACE FUNCTION classroom_private.snapshot(
  p_room_id uuid,
  p_uid uuid,
  p_after_event bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.classroom_rooms;
  v_members jsonb;
  v_events jsonb;
  v_sequence bigint;
  v_is_host boolean;
BEGIN
  SELECT * INTO STRICT v_room FROM public.classroom_rooms WHERE id = p_room_id;
  PERFORM classroom_private.expire_members(p_room_id);
  v_is_host := classroom_private.is_room_host(p_room_id, p_uid);
  SELECT last_sequence INTO STRICT v_sequence FROM public.classroom_members WHERE room_id = p_room_id AND user_id = p_uid;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'userId', m.user_id,
      'name', m.name,
      'avatarId', prof.avatar_id,
      'visible', m.visible,
      'online', m.online AND m.left_at IS NULL,
      'isHost', (m.is_host OR m.user_id = v_room.host_id),
      'joinedAt', extract(epoch FROM m.joined_at) * 1000,
      'lastSeenAt', extract(epoch FROM m.last_seen_at) * 1000,
      'answers', m.answers,
      'choices', CASE WHEN v_is_host THEN m.choice_map ELSE '{}'::jsonb END,
      'stars', coalesce(up.stars, 0)
    ) ORDER BY m.joined_at, m.user_id), '[]'::jsonb)
  INTO v_members
  FROM public.classroom_members m
  LEFT JOIN public.user_progress up ON up.user_id = m.user_id
  LEFT JOIN public.user_profiles prof ON prof.id = m.user_id
  WHERE m.room_id = p_room_id AND (v_is_host OR m.left_at IS NULL);

  IF p_after_event IS NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', id::text, 'type', kind, 'userId', user_id, 'name', name,
        'at', extract(epoch FROM happened_at) * 1000, 'streak', streak
      ) ORDER BY id), '[]'::jsonb)
    INTO v_events
    FROM (
      SELECT * FROM public.classroom_events
      WHERE room_id = p_room_id AND (v_is_host OR kind = 'STREAK')
      ORDER BY id DESC LIMIT 100
    ) recent;
  ELSE
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', id::text, 'type', kind, 'userId', user_id, 'name', name,
        'at', extract(epoch FROM happened_at) * 1000, 'streak', streak
      ) ORDER BY id), '[]'::jsonb)
    INTO v_events
    FROM (
      SELECT * FROM public.classroom_events
      WHERE room_id = p_room_id AND (v_is_host OR kind = 'STREAK') AND id > p_after_event
      ORDER BY id LIMIT 100
    ) recent;
  END IF;

  RETURN jsonb_build_object(
    'roomId', v_room.id,
    'roomName', v_room.name,
    'hostId', CASE WHEN v_is_host THEN p_uid ELSE v_room.host_id END,
    'closed', v_room.closed_at IS NOT NULL,
    'sequence', v_sequence,
    'focusQuestionId', v_room.focus_question_id,
    'participantCount', (SELECT count(*) FROM public.classroom_members WHERE room_id = p_room_id AND left_at IS NULL),
    'announcement', CASE WHEN v_room.announcement_id = 0 THEN NULL ELSE
      jsonb_build_object('id', v_room.announcement_id::text, 'text', v_room.announcement) END,
    'members', v_members,
    'events', v_events
  );
END;
$$;

-- 7. update_room_member: allow multi-device hosts without sequence collision
CREATE OR REPLACE FUNCTION public.update_room_member(
  p_room_id uuid,
  p_connection_id uuid,
  p_visible boolean,
  p_answers jsonb,
  p_sequence bigint,
  p_after_event bigint DEFAULT NULL,
  p_streak integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_member public.classroom_members;
  v_is_host boolean;
  v_answers jsonb;
BEGIN
  v_uid := classroom_private.assert_member(p_room_id, p_connection_id);
  IF EXISTS(SELECT 1 FROM public.classroom_rooms WHERE id = p_room_id AND closed_at IS NOT NULL) THEN
    RETURN classroom_private.snapshot(p_room_id, v_uid, p_after_event);
  END IF;
  IF p_visible IS NULL OR p_sequence IS NULL OR p_sequence NOT BETWEEN 1 AND 9007199254740991
      OR p_answers IS NULL OR jsonb_typeof(p_answers) <> 'object' OR octet_length(p_answers::text) > 65536 THEN
    RAISE EXCEPTION 'INVALID_INPUT';
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_each(p_answers) a WHERE a.key !~ '^[1-9][0-9]{0,14}$'
      OR jsonb_typeof(a.value) NOT IN ('boolean', 'null')) THEN
    RAISE EXCEPTION 'INVALID_INPUT';
  END IF;

  PERFORM classroom_private.expire_members(p_room_id);
  SELECT * INTO STRICT v_member FROM public.classroom_members WHERE room_id = p_room_id AND user_id = v_uid;
  v_is_host := classroom_private.is_room_host(p_room_id, v_uid);

  IF NOT v_is_host AND p_sequence <= v_member.last_sequence THEN
    RETURN classroom_private.snapshot(p_room_id, v_uid, p_after_event);
  END IF;

  IF NOT v_member.online AND NOT v_is_host THEN
    INSERT INTO public.classroom_events(room_id, user_id, name, kind)
    VALUES(p_room_id, v_uid, v_member.name, 'ONLINE');
  END IF;
  IF v_member.visible <> p_visible AND NOT v_is_host THEN
    INSERT INTO public.classroom_events(room_id, user_id, name, kind)
    VALUES(p_room_id, v_uid, v_member.name, CASE WHEN p_visible THEN 'RETURN' ELSE 'AWAY' END);
  END IF;
  IF p_streak IS NOT NULL AND p_streak IN (3, 5, 10, 15, 20) THEN
    INSERT INTO public.classroom_events(room_id, user_id, name, kind, streak)
    VALUES(p_room_id, v_uid, v_member.name, 'STREAK', p_streak);
  END IF;

  SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_answers
    FROM jsonb_each(v_member.answers || p_answers) WHERE value <> 'null'::jsonb;

  UPDATE public.classroom_members
  SET visible = CASE WHEN v_is_host THEN true ELSE p_visible END,
      online = true,
      last_seen_at = clock_timestamp(),
      answers = v_answers,
      last_sequence = GREATEST(last_sequence, p_sequence)
  WHERE room_id = p_room_id AND user_id = v_uid;

  RETURN classroom_private.snapshot(p_room_id, v_uid, p_after_event);
END;
$$;

-- 8. join_room: auto-enroll student into room's organization when joining via QR (?oda=)
DROP FUNCTION IF EXISTS public.join_room(uuid, text, uuid, boolean);

CREATE OR REPLACE FUNCTION public.join_room(
  p_room_id uuid DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_connection_id uuid DEFAULT NULL,
  p_visible boolean DEFAULT true,
  p_auto_join_org boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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
    IF p_auto_join_org AND p_room_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.organization_members om WHERE om.user_id = v_uid
    ) THEN
      INSERT INTO public.organization_members (organization_id, user_id, role)
      VALUES (v_room.organization_id, v_uid, 'student')
      ON CONFLICT (user_id) DO NOTHING;
    ELSE
      RAISE EXCEPTION 'ORG_MEMBER_REQUIRED';
    END IF;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_room.id::text, 1));
  RETURN classroom_private.upsert_member(v_room, v_uid, p_connection_id, p_visible);
END;
$$;

REVOKE ALL ON FUNCTION
  classroom_private.is_org_staff(uuid, uuid),
  classroom_private.is_room_host(uuid, uuid),
  classroom_private.assert_connection_slot(uuid, uuid),
  classroom_private.upsert_member(public.classroom_rooms, uuid, uuid, boolean),
  classroom_private.snapshot(uuid, uuid, bigint)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.join_room(uuid, text, uuid, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_room(uuid, text, uuid, boolean, boolean) TO authenticated;

COMMIT;
