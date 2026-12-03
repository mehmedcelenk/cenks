-- Exclude institutional staff (owner/teacher) from student-only institution stats and wrong-attempt counters.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_institution_question_stats()
RETURNS TABLE (
    question_id INTEGER,
    total_count INTEGER,
    choice_counts JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_org_id uuid;
BEGIN
    IF v_uid IS NULL THEN
        RETURN;
    END IF;

    SELECT m.organization_id
    INTO v_org_id
    FROM public.organization_members m
    JOIN public.organizations o ON o.id = m.organization_id
    WHERE m.user_id = v_uid
      AND m.role IN ('owner', 'teacher')
      AND o.plan = 'institutional'
      AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
    LIMIT 1;

    IF v_org_id IS NULL THEN
        RETURN;
    END IF;

    RETURN QUERY
    WITH raw_answers AS (
        SELECT
            (kv.key)::INTEGER AS qid,
            kv.value AS choice
        FROM public.user_progress up
        JOIN public.organization_members om ON om.user_id = up.user_id,
        LATERAL jsonb_each_text(up.choices) AS kv(key, value)
        WHERE om.organization_id = v_org_id
          AND om.role = 'student'
          AND jsonb_typeof(up.choices) = 'object'
          AND kv.key ~ '^[0-9]+$'
          AND kv.value IN ('A', 'B', 'C', 'D', 'E')
    ),
    per_choice AS (
        SELECT
            ra.qid,
            ra.choice,
            COUNT(*)::INTEGER AS cnt
        FROM raw_answers ra
        GROUP BY ra.qid, ra.choice
    )
    SELECT
        pc.qid AS question_id,
        SUM(pc.cnt)::INTEGER AS total_count,
        jsonb_object_agg(pc.choice, pc.cnt) AS choice_counts
    FROM per_choice pc
    GROUP BY pc.qid;
END;
$$;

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
  IF EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.organizations o ON o.id = m.organization_id
    WHERE m.user_id = v_uid
      AND m.role IN ('owner', 'teacher')
      AND o.plan = 'institutional'
      AND (o.plan_expires_at IS NULL OR o.plan_expires_at > now())
  ) THEN
    RETURN;
  END IF;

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

COMMIT;
