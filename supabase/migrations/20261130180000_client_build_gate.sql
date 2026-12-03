-- Minimum istemci sürümü kapısı: eski (önbellekteki) uygulama sürümleri sınıf işlemlerinden çıkarılır.
-- Başlangıçta min_build NULL'dır: kapı KAPALI. İstemci yayınlandıktan sonra elle yükseltilir:
--   UPDATE classroom_private.client_policy SET min_build = <epoch_saniye>, updated_at = now();
-- Geri almak için min_build = NULL yapın. leave_room kasıtlı olarak kapı dışındadır.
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

CREATE OR REPLACE FUNCTION classroom_private.assert_member(p_room_id uuid, p_connection_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  PERFORM classroom_private.assert_client_current();
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 0));
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_room_id::text, 1));
  IF NOT EXISTS (SELECT 1 FROM public.classroom_members
      WHERE room_id = p_room_id AND user_id = v_uid AND connection_id = p_connection_id AND left_at IS NULL) THEN
    RAISE EXCEPTION 'CONNECTION_REPLACED';
  END IF;
  RETURN v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION classroom_private.assert_connection_slot(p_uid uuid, p_connection_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM classroom_private.assert_client_current();
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_uid::text, 0));
  IF EXISTS (SELECT 1 FROM public.classroom_members m JOIN public.classroom_rooms r ON r.id = m.room_id
    WHERE m.user_id = p_uid AND m.left_at IS NULL AND r.closed_at IS NULL
      AND m.last_seen_at >= clock_timestamp() - interval '15 seconds' AND m.connection_id <> p_connection_id) THEN
    RAISE EXCEPTION 'CONNECTION_ACTIVE';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION classroom_private.assert_client_current(),
  classroom_private.assert_member(uuid, uuid),
  classroom_private.assert_connection_slot(uuid, uuid) FROM PUBLIC, anon, authenticated;

COMMIT;
