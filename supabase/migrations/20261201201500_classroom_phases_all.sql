-- Phases 1-3: Classroom kick, focus question sync, live choice distribution, and replayable question drawings.
BEGIN;

ALTER TABLE public.classroom_rooms
  ADD COLUMN IF NOT EXISTS focus_question_id integer;

ALTER TABLE public.classroom_members
  ADD COLUMN IF NOT EXISTS choice_map jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION classroom_private.snapshot(p_room_id uuid, p_uid uuid, p_after_event bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_room public.classroom_rooms; v_members jsonb; v_events jsonb; v_sequence bigint;
BEGIN
  SELECT * INTO STRICT v_room FROM public.classroom_rooms WHERE id = p_room_id;
  PERFORM classroom_private.expire_members(p_room_id);
  SELECT last_sequence INTO STRICT v_sequence FROM public.classroom_members WHERE room_id = p_room_id AND user_id = p_uid;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'userId', m.user_id,
      'name', m.name,
      'visible', m.visible,
      'online', m.online AND m.left_at IS NULL,
      'joinedAt', extract(epoch FROM m.joined_at) * 1000,
      'lastSeenAt', extract(epoch FROM m.last_seen_at) * 1000,
      'answers', m.answers,
      'choices', CASE WHEN v_room.host_id = p_uid THEN m.choice_map ELSE '{}'::jsonb END,
      'stars', coalesce(up.stars, 0)
    ) ORDER BY m.joined_at, m.user_id), '[]'::jsonb)
  INTO v_members
  FROM public.classroom_members m
  LEFT JOIN public.user_progress up ON up.user_id = m.user_id
  WHERE m.room_id = p_room_id AND (v_room.host_id = p_uid OR m.left_at IS NULL);

  IF p_after_event IS NULL THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', id::text, 'type', kind, 'userId', user_id, 'name', name,
        'at', extract(epoch FROM happened_at) * 1000, 'streak', streak
      ) ORDER BY id), '[]'::jsonb)
    INTO v_events
    FROM (
      SELECT * FROM public.classroom_events
      WHERE room_id = p_room_id AND (v_room.host_id = p_uid OR kind = 'STREAK')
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
      WHERE room_id = p_room_id AND (v_room.host_id = p_uid OR kind = 'STREAK') AND id > p_after_event
      ORDER BY id LIMIT 100
    ) recent;
  END IF;

  RETURN jsonb_build_object(
    'roomId', v_room.id,
    'roomName', v_room.name,
    'hostId', v_room.host_id,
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

CREATE OR REPLACE FUNCTION public.kick_room_member(p_room_id uuid, p_target_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); v_name text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_room_id IS NULL OR p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'INVALID_INPUT';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_room_id::text, 1));
  IF NOT EXISTS (SELECT 1 FROM public.classroom_rooms WHERE id = p_room_id AND host_id = v_uid AND closed_at IS NULL) THEN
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

CREATE OR REPLACE FUNCTION public.set_room_focus_question(p_room_id uuid, p_question_id integer DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_room_id::text, 1));
  UPDATE public.classroom_rooms
  SET focus_question_id = p_question_id
  WHERE id = p_room_id AND host_id = v_uid AND closed_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  RETURN true;
END;
$$;

CREATE TABLE IF NOT EXISTS public.question_drawings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  question_id integer NOT NULL CHECK (question_id > 0),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  strokes jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_question_drawings_org_q ON public.question_drawings (organization_id, question_id);

ALTER TABLE public.question_drawings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.question_drawings FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_question_drawing(p_question_id integer, p_strokes jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_org_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_question_id IS NULL OR p_question_id <= 0 OR p_strokes IS NULL OR jsonb_typeof(p_strokes) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_INPUT';
  END IF;
  SELECT m.organization_id INTO v_org_id
  FROM public.organization_members m
  JOIN public.organizations o ON o.id = m.organization_id
  WHERE m.user_id = v_uid
    AND m.role IN ('owner', 'teacher')
    AND o.plan = 'institutional'
    AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
  LIMIT 1;
  IF v_org_id IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  INSERT INTO public.question_drawings (organization_id, question_id, author_id, strokes, updated_at)
  VALUES (v_org_id, p_question_id, v_uid, p_strokes, now())
  ON CONFLICT (organization_id, question_id)
  DO UPDATE SET author_id = excluded.author_id, strokes = excluded.strokes, updated_at = now();
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_question_drawings(p_question_ids integer[])
RETURNS TABLE (question_id integer, strokes jsonb, updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_org_id uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  SELECT m.organization_id INTO v_org_id
  FROM public.organization_members m
  WHERE m.user_id = v_uid
  LIMIT 1;
  IF v_org_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT d.question_id, d.strokes, d.updated_at
  FROM public.question_drawings d
  WHERE d.organization_id = v_org_id
    AND (p_question_ids IS NULL OR d.question_id = ANY(p_question_ids));
END;
$$;

REVOKE ALL ON FUNCTION public.kick_room_member(uuid, uuid),
  public.set_room_focus_question(uuid, integer),
  public.save_question_drawing(integer, jsonb),
  public.get_question_drawings(integer[])
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.kick_room_member(uuid, uuid),
  public.set_room_focus_question(uuid, integer),
  public.save_question_drawing(integer, jsonb),
  public.get_question_drawings(integer[])
  TO authenticated;

COMMIT;
