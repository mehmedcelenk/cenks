-- Allow teachers to share organization invite links and allow multi-owner promotion/demotion with last-owner protection.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_my_organization()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;

  SELECT jsonb_build_object(
    'id', o.id,
    'name', o.name,
    'invite_code', CASE WHEN m.role IN ('owner', 'teacher') THEN o.invite_code ELSE '' END,
    'plan', o.plan,
    'plan_expires_at', o.plan_expires_at,
    'role', m.role,
    'joined_at', m.joined_at
  )
  INTO v_result
  FROM public.organization_members m
  JOIN public.organizations o ON o.id = m.organization_id
  WHERE m.user_id = v_uid
  LIMIT 1;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_organization_member_role(p_user_id uuid, p_role text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_target_role text;
  v_owner_count int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_user_id IS NULL OR p_role NOT IN ('owner', 'teacher', 'student') THEN
    RAISE EXCEPTION 'INVALID_INPUT';
  END IF;

  SELECT organization_id
  INTO v_org_id
  FROM public.organization_members
  WHERE user_id = v_uid AND role = 'owner'
  LIMIT 1;

  IF v_org_id IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_org_id::text, 32));
  SELECT role INTO v_target_role
  FROM public.organization_members
  WHERE organization_id = v_org_id AND user_id = p_user_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'MEMBER_NOT_FOUND'; END IF;

  IF v_target_role = 'owner' AND p_role <> 'owner' THEN
    SELECT count(*) INTO v_owner_count
    FROM public.organization_members
    WHERE organization_id = v_org_id AND role = 'owner';

    IF v_owner_count <= 1 THEN
      RAISE EXCEPTION 'LAST_OWNER_REQUIRED';
    END IF;
  END IF;

  UPDATE public.organization_members
  SET role = p_role
  WHERE organization_id = v_org_id AND user_id = p_user_id;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_organization()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_member public.organization_members;
  v_owner_count int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 31));
  SELECT * INTO v_member FROM public.organization_members WHERE user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_IN_ORGANIZATION'; END IF;

  IF v_member.role = 'owner' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_member.organization_id::text, 32));
    SELECT count(*) INTO v_owner_count
    FROM public.organization_members
    WHERE organization_id = v_member.organization_id AND role = 'owner';

    IF v_owner_count <= 1 THEN
      RAISE EXCEPTION 'LAST_OWNER_REQUIRED';
    END IF;
  END IF;

  DELETE FROM public.organization_members
  WHERE organization_id = v_member.organization_id AND user_id = v_uid;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_organization(),
  public.set_organization_member_role(uuid, text),
  public.leave_organization()
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_my_organization(),
  public.set_organization_member_role(uuid, text),
  public.leave_organization()
  TO authenticated;

COMMIT;
