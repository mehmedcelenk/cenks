-- Classroom leaderboard (stars/Arz rank for all room members), live STREAK events, and PWA push subscriptions.
BEGIN;

ALTER TABLE public.classroom_events
  ADD COLUMN IF NOT EXISTS streak integer;

ALTER TABLE public.classroom_events
  DROP CONSTRAINT IF EXISTS classroom_events_kind_check;

ALTER TABLE public.classroom_events
  ADD CONSTRAINT classroom_events_kind_check
  CHECK (kind IN ('JOIN', 'LEAVE', 'AWAY', 'RETURN', 'OFFLINE', 'ONLINE', 'STREAK'));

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
    'participantCount', (SELECT count(*) FROM public.classroom_members WHERE room_id = p_room_id AND left_at IS NULL),
    'announcement', CASE WHEN v_room.announcement_id = 0 THEN NULL ELSE
      jsonb_build_object('id', v_room.announcement_id::text, 'text', v_room.announcement) END,
    'members', v_members,
    'events', v_events
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_room_member(
  p_room_id uuid,
  p_connection_id uuid,
  p_visible boolean,
  p_answers jsonb,
  p_sequence bigint,
  p_after_event bigint DEFAULT NULL,
  p_streak integer DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid; v_member public.classroom_members; v_host uuid; v_answers jsonb;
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
  IF p_sequence <= v_member.last_sequence THEN
    RETURN classroom_private.snapshot(p_room_id, v_uid, p_after_event);
  END IF;
  SELECT host_id INTO v_host FROM public.classroom_rooms WHERE id = p_room_id;
  IF NOT v_member.online THEN
    INSERT INTO public.classroom_events(room_id, user_id, name, kind) VALUES(p_room_id, v_uid, v_member.name, 'ONLINE');
  END IF;
  IF v_member.visible <> p_visible AND v_host <> v_uid THEN
    INSERT INTO public.classroom_events(room_id, user_id, name, kind)
      VALUES(p_room_id, v_uid, v_member.name, CASE WHEN p_visible THEN 'RETURN' ELSE 'AWAY' END);
  END IF;
  IF p_streak IS NOT NULL AND p_streak IN (3, 5, 10, 15, 20) THEN
    INSERT INTO public.classroom_events(room_id, user_id, name, kind, streak)
      VALUES(p_room_id, v_uid, v_member.name, 'STREAK', p_streak);
  END IF;
  SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_answers
    FROM jsonb_each(v_member.answers || p_answers) WHERE value <> 'null'::jsonb;
  UPDATE public.classroom_members SET visible = p_visible, online = true, last_seen_at = clock_timestamp(),
    answers = v_answers, last_sequence = p_sequence WHERE room_id = p_room_id AND user_id = v_uid;
  RETURN classroom_private.snapshot(p_room_id, v_uid, p_after_event);
END;
$$;

REVOKE ALL ON FUNCTION public.update_room_member(uuid, uuid, boolean, jsonb, bigint, bigint, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_room_member(uuid, uuid, boolean, jsonb, bigint, bigint, integer) TO authenticated;

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON public.push_subscriptions (user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON public.push_subscriptions TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'push_subscriptions' AND policyname = 'Users manage own push subscriptions'
  ) THEN
    CREATE POLICY "Users manage own push subscriptions"
      ON public.push_subscriptions FOR ALL TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;
END $$;

COMMIT;
