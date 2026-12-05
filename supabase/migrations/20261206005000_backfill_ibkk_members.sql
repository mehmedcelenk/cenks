-- Mevcut tüm kayıtlı kullanıcıları ('emin' hariç) İBKK kurumuna öğrenci olarak bağlar.
-- get_institution_question_stats() zaten organization_members JOIN user_progress ile çalıştığından
-- tüm geçmiş çözümler anında İBKK kurum istatistiklerine dahil olur.
BEGIN;

DO $$
DECLARE
  v_ibkk_id uuid;
BEGIN
  SELECT id INTO v_ibkk_id
  FROM public.organizations
  WHERE lower(btrim(name)) IN ('ibkk', 'i̇bkk')
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_ibkk_id IS NULL THEN
    RAISE NOTICE 'İBKK kurumu bulunamadı; backfill atlandı.';
    RETURN;
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role)
  SELECT v_ibkk_id, u.id, 'student'
  FROM auth.users u
  LEFT JOIN public.user_profiles p ON p.id = u.id
  WHERE lower(coalesce(p.username, u.raw_user_meta_data ->> 'username', '')) <> 'emin'
  ON CONFLICT (user_id) DO NOTHING;
END $$;

COMMIT;
