-- Kurum ortak hoca girişi (tek ID + tek şifre + kayıtlı hoca adları)
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS teacher_login_code text,
  ADD COLUMN IF NOT EXISTS teacher_login_pin text,
  ADD COLUMN IF NOT EXISTS teacher_names text[] NOT NULL DEFAULT '{}'::text[];

CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_teacher_login_code
  ON public.organizations (lower(btrim(teacher_login_code)))
  WHERE teacher_login_code IS NOT NULL;
