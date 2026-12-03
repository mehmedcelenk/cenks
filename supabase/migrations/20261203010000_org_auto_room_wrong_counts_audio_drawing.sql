-- 1. Tüm Kurumda Otomatik Oturum (organization_id + auto_join_org)
ALTER TABLE public.classroom_rooms
  ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS auto_join_org boolean NOT NULL DEFAULT false;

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
  v_clean_name text := btrim(coalesce(p_room_name, ''));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  SELECT om.organization_id, om.role INTO v_org_id, v_role
  FROM public.organization_members om
  JOIN public.organizations o ON o.id = om.organization_id
  WHERE om.user_id = v_uid AND o.plan = 'institutional'
  LIMIT 1;
  IF v_org_id IS NULL OR v_role NOT IN ('owner', 'teacher') THEN
    RAISE EXCEPTION 'ORG_STAFF_REQUIRED';
  END IF;
  IF v_clean_name = '' THEN v_clean_name := 'Kurum Oturumu'; END IF;

  UPDATE public.classroom_rooms
  SET auto_join_org = false
  WHERE organization_id = v_org_id AND auto_join_org = true AND closed_at IS NULL;

  INSERT INTO public.classroom_rooms (name, host_id, organization_id, auto_join_org)
  VALUES (v_clean_name, v_uid, v_org_id, true)
  RETURNING id INTO v_room_id;

  RETURN jsonb_build_object('roomId', v_room_id, 'roomName', v_clean_name);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_active_organization_room()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_room record;
BEGIN
  IF v_uid IS NULL THEN RETURN NULL; END IF;
  SELECT organization_id INTO v_org_id FROM public.organization_members WHERE user_id = v_uid LIMIT 1;
  IF v_org_id IS NULL THEN RETURN NULL; END IF;
  SELECT id, name INTO v_room
  FROM public.classroom_rooms
  WHERE organization_id = v_org_id AND auto_join_org = true AND closed_at IS NULL
  ORDER BY created_at DESC LIMIT 1;
  IF v_room.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('roomId', v_room.id, 'roomName', v_room.name);
END;
$$;

GRANT EXECUTE ON FUNCTION public.start_organization_room(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_active_organization_room() TO authenticated;

-- 2. Rövanş/tekrar dahil her yanlış işaretlemede +1 artan yanlış sayacı
ALTER TABLE public.user_progress
  ADD COLUMN IF NOT EXISTS wrong_counts jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.record_wrong_attempt(p_question_id integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_key text := p_question_id::text;
BEGIN
  IF v_uid IS NULL OR p_question_id IS NULL OR p_question_id <= 0 THEN RETURN; END IF;
  INSERT INTO public.user_progress (user_id, wrong_counts, updated_at)
  VALUES (v_uid, jsonb_build_object(v_key, 1), now())
  ON CONFLICT (user_id) DO UPDATE
  SET wrong_counts = jsonb_set(
        coalesce(public.user_progress.wrong_counts, '{}'::jsonb),
        ARRAY[v_key],
        to_jsonb(coalesce((public.user_progress.wrong_counts ->> v_key)::int, 0) + 1),
        true
      ),
      updated_at = now();
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_wrong_attempt(integer) TO authenticated;

-- 3. Soru çizimlerine ses kaydı desteği (audio_data: kısa opus/mp4 data URL)
ALTER TABLE public.question_drawings
  ADD COLUMN IF NOT EXISTS audio_data text;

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
  v_role text;
BEGIN
  IF v_uid IS NULL OR p_question_id IS NULL OR p_question_id <= 0 THEN RETURN false; END IF;
  SELECT om.organization_id, om.role INTO v_org_id, v_role
  FROM public.organization_members om
  JOIN public.organizations o ON o.id = om.organization_id
  WHERE om.user_id = v_uid AND o.plan = 'institutional'
  LIMIT 1;
  IF v_org_id IS NULL OR v_role NOT IN ('owner', 'teacher') THEN RETURN false; END IF;

  INSERT INTO public.question_drawings (organization_id, question_id, author_id, strokes, audio_data, updated_at)
  VALUES (v_org_id, p_question_id, v_uid, coalesce(p_strokes, '[]'::jsonb), p_audio_data, now())
  ON CONFLICT (organization_id, question_id) DO UPDATE
  SET author_id = v_uid, strokes = EXCLUDED.strokes, audio_data = EXCLUDED.audio_data, updated_at = now();
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_question_drawings()
RETURNS TABLE(question_id integer, strokes jsonb, audio_data text, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  SELECT organization_id INTO v_org_id FROM public.organization_members WHERE user_id = v_uid LIMIT 1;
  IF v_org_id IS NULL THEN RETURN; END IF;
  RETURN QUERY
  SELECT qd.question_id, qd.strokes, qd.audio_data, qd.updated_at
  FROM public.question_drawings qd
  WHERE qd.organization_id = v_org_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_question_drawing(integer, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_question_drawings() TO authenticated;
