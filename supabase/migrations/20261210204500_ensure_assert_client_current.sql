-- Ensure classroom_private.assert_client_current() exists in production DB
-- (required by classroom_private.assert_connection_slot in 20261208220000).
BEGIN;

CREATE TABLE IF NOT EXISTS classroom_private.client_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  min_build bigint CHECK (min_build IS NULL OR min_build >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO classroom_private.client_policy(singleton, min_build) VALUES (true, NULL) ON CONFLICT DO NOTHING;
REVOKE ALL ON classroom_private.client_policy FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION classroom_private.assert_client_current()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_min bigint;
  v_info text;
  v_build bigint := 0;
BEGIN
  SELECT min_build INTO v_min FROM classroom_private.client_policy WHERE singleton;
  IF v_min IS NULL THEN RETURN; END IF;
  BEGIN
    v_info := (nullif(current_setting('request.headers', true), '')::json) ->> 'x-client-info';
  EXCEPTION WHEN others THEN v_info := NULL;
  END;
  v_info := substring(coalesce(v_info, '') from 'ortaklar-build/([0-9]{1,12})');
  IF v_info IS NOT NULL THEN v_build := v_info::bigint; END IF;
  IF v_build < v_min THEN RAISE EXCEPTION 'CLIENT_OUTDATED'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION classroom_private.assert_client_current() FROM PUBLIC, anon, authenticated;

COMMIT;
