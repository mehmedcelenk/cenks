-- Kurum ortak yönetici şifresi (tek ID + iki şifre: owner vs teacher)
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS owner_login_pin text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_organizations_distinct_login_pins'
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT chk_organizations_distinct_login_pins
      CHECK (owner_login_pin IS NULL OR teacher_login_pin IS NULL OR owner_login_pin <> teacher_login_pin);
  END IF;
END $$;
