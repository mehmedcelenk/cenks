-- Allow an authenticated user (verified via current password) to update their username uniquely.
BEGIN;

CREATE OR REPLACE FUNCTION public.update_my_account_username(
  p_new_username text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean text;
  v_current_display text;
  v_base_name text;
  v_next_display text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  v_clean := lower(btrim(ltrim(coalesce(p_new_username, ''), '@')));
  IF v_clean !~ '^[a-z0-9]{3,24}$' THEN
    RAISE EXCEPTION 'INVALID_USERNAME';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE lower(up.username) = v_clean AND up.id <> v_uid
  ) THEN
    RAISE EXCEPTION 'USERNAME_TAKEN';
  END IF;

  SELECT up.display_name INTO v_current_display
  FROM public.user_profiles up
  WHERE up.id = v_uid;

  v_base_name := btrim(regexp_replace(coalesce(v_current_display, ''), '\s*\(@[^)]+\)\s*$', ''));
  v_next_display := CASE
    WHEN v_base_name <> '' THEN v_base_name || ' (@' || v_clean || ')'
    ELSE '@' || v_clean
  END;

  INSERT INTO public.user_profiles (id, username, display_name, updated_at)
  VALUES (v_uid, v_clean, v_next_display, now())
  ON CONFLICT (id) DO UPDATE
  SET username = EXCLUDED.username,
      display_name = EXCLUDED.display_name,
      updated_at = now();

  RETURN jsonb_build_object('username', v_clean, 'displayName', v_next_display);
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_account_username(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_account_username(text) TO authenticated, service_role;

COMMIT;
