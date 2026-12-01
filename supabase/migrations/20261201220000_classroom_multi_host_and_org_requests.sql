-- Multi-host classroom support (including multi-device for hosts) + organization search & join requests.
BEGIN;

ALTER TABLE public.classroom_members
  ADD COLUMN IF NOT EXISTS is_host boolean NOT NULL DEFAULT false;

UPDATE public.classroom_members m
SET is_host = true
FROM public.classroom_rooms r
WHERE r.id = m.room_id AND r.host_id = m.user_id AND NOT m.is_host;

CREATE OR REPLACE FUNCTION classroom_private.is_room_host(p_room_id uuid, p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.classroom_rooms r
    WHERE r.id = p_room_id AND r.host_id = p_uid
  ) OR EXISTS (
    SELECT 1 FROM public.classroom_members m
    WHERE m.room_id = p_room_id AND m.user_id = p_uid AND m.is_host = true AND m.left_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION classroom_private.snapshot(p_room_id uuid, p_uid uuid, p_after_event bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_room public.classroom_rooms; v_members jsonb; v_events jsonb; v_sequence bigint; v_is_host boolean;
BEGIN
  SELECT * INTO STRICT v_room FROM public.classroom_rooms WHERE id = p_room_id;
  PERFORM classroom_private.expire_members(p_room_id);
  v_is_host := classroom_private.is_room_host(p_room_id, p_uid);
  SELECT last_sequence INTO STRICT v_sequence FROM public.classroom_members WHERE room_id = p_room_id AND user_id = p_uid;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'userId', m.user_id,
      'name', m.name,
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

CREATE OR REPLACE FUNCTION public.set_room_member_host(p_room_id uuid, p_target_user_id uuid, p_is_host boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); v_creator uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_room_id IS NULL OR p_target_user_id IS NULL OR p_is_host IS NULL THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_room_id::text, 1));
  IF NOT classroom_private.is_room_host(p_room_id, v_uid) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT host_id INTO v_creator FROM public.classroom_rooms WHERE id = p_room_id AND closed_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'ROOM_CLOSED'; END IF;
  IF p_target_user_id = v_creator AND NOT p_is_host THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  UPDATE public.classroom_members
  SET is_host = p_is_host
  WHERE room_id = p_room_id AND user_id = p_target_user_id AND left_at IS NULL;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION classroom_private.assert_member(p_room_id uuid, p_connection_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 0));
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_room_id::text, 1));
  IF classroom_private.is_room_host(p_room_id, v_uid) THEN
    IF NOT EXISTS (SELECT 1 FROM public.classroom_members WHERE room_id = p_room_id AND user_id = v_uid AND left_at IS NULL) THEN
      RAISE EXCEPTION 'CONNECTION_REPLACED';
    END IF;
    RETURN v_uid;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.classroom_members
      WHERE room_id = p_room_id AND user_id = v_uid AND connection_id = p_connection_id AND left_at IS NULL) THEN
    RAISE EXCEPTION 'CONNECTION_REPLACED';
  END IF;
  RETURN v_uid;
END;
$$;

CREATE TABLE IF NOT EXISTS public.organization_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_join_requests_org ON public.organization_join_requests (organization_id, status);
ALTER TABLE public.organization_join_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_join_requests FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.search_organizations(p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_q text := btrim(coalesce(p_query, '')); v_res jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF char_length(v_q) < 2 THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) ORDER BY o.name), '[]'::jsonb)
  INTO v_res
  FROM (
    SELECT id, name FROM public.organizations
    WHERE name ILIKE '%' || v_q || '%'
    ORDER BY name LIMIT 8
  ) o;
  RETURN v_res;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_join_organization(p_organization_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_organization_id IS NULL THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
  IF EXISTS (SELECT 1 FROM public.organization_members WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'ALREADY_IN_ORGANIZATION';
  END IF;
  INSERT INTO public.organization_join_requests (organization_id, user_id, status)
  VALUES (p_organization_id, v_uid, 'pending')
  ON CONFLICT (organization_id, user_id)
  DO UPDATE SET status = 'pending', created_at = now();
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_organization_join_requests()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_org_id uuid; v_res jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  SELECT organization_id INTO v_org_id FROM public.organization_members WHERE user_id = v_uid AND role = 'owner' LIMIT 1;
  IF v_org_id IS NULL THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'user_id', r.user_id,
    'name', left(coalesce(nullif(p.display_name, ''), nullif(p.username, ''), 'Üye'), 80),
    'created_at', r.created_at
  ) ORDER BY r.created_at ASC), '[]'::jsonb)
  INTO v_res
  FROM public.organization_join_requests r
  LEFT JOIN public.user_profiles p ON p.id = r.user_id
  WHERE r.organization_id = v_org_id AND r.status = 'pending';
  RETURN v_res;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_organization_join_request(p_request_id uuid, p_approve boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_org_id uuid; v_req public.organization_join_requests;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  SELECT organization_id INTO v_org_id FROM public.organization_members WHERE user_id = v_uid AND role = 'owner' LIMIT 1;
  IF v_org_id IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO v_req FROM public.organization_join_requests WHERE id = p_request_id AND organization_id = v_org_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBER_NOT_FOUND'; END IF;
  IF p_approve THEN
    INSERT INTO public.organization_members (organization_id, user_id, role)
    VALUES (v_org_id, v_req.user_id, 'student')
    ON CONFLICT (user_id) DO NOTHING;
    UPDATE public.organization_join_requests SET status = 'approved' WHERE id = v_req.id;
  ELSE
    UPDATE public.organization_join_requests SET status = 'rejected' WHERE id = v_req.id;
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_room_member_host(uuid, uuid, boolean),
  public.search_organizations(text),
  public.request_join_organization(uuid),
  public.list_organization_join_requests(),
  public.resolve_organization_join_request(uuid, boolean)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.set_room_member_host(uuid, uuid, boolean),
  public.search_organizations(text),
  public.request_join_organization(uuid),
  public.list_organization_join_requests(),
  public.resolve_organization_join_request(uuid, boolean)
  TO authenticated;

COMMIT;
