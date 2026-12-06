-- Allow organization owners to manually add (or update role of) members by username.
BEGIN;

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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF p_role NOT IN ('student', 'teacher', 'owner') THEN
    RAISE EXCEPTION 'INVALID_ROLE';
  END IF;

  SELECT m.organization_id
  INTO v_org_id
  FROM public.organization_members m
  WHERE m.user_id = v_uid
    AND m.role = 'owner'
  LIMIT 1;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'OWNER_REQUIRED';
  END IF;

  v_clean := lower(btrim(ltrim(coalesce(p_username, ''), '@')));
  IF v_clean = '' OR char_length(v_clean) < 2 OR char_length(v_clean) > 32 THEN
    RAISE EXCEPTION 'INVALID_USERNAME';
  END IF;

  SELECT up.id
  INTO v_target_uid
  FROM public.user_profiles up
  WHERE lower(up.username) = v_clean
  LIMIT 1;

  IF v_target_uid IS NULL THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  SELECT m.organization_id
  INTO v_existing_org
  FROM public.organization_members m
  WHERE m.user_id = v_target_uid
  LIMIT 1;

  IF v_existing_org IS NOT NULL AND v_existing_org <> v_org_id THEN
    RAISE EXCEPTION 'ALREADY_IN_OTHER_ORG';
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role)
  VALUES (v_org_id, v_target_uid, p_role)
  ON CONFLICT (user_id) DO UPDATE
  SET role = EXCLUDED.role;

  RETURN jsonb_build_object('userId', v_target_uid, 'role', p_role);
END;
$$;

REVOKE ALL ON FUNCTION public.add_organization_member_by_username(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_organization_member_by_username(text, text) TO authenticated, service_role;

COMMIT;
