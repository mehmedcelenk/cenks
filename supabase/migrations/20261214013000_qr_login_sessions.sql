-- Akıllı tahta karekod ile geçici giriş oturumları (yalnızca service_role erişir)
CREATE TABLE IF NOT EXISTS public.qr_login_sessions (
  token text PRIMARY KEY,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'consumed')),
  session_payload jsonb,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.qr_login_sessions ENABLE ROW LEVEL SECURITY;
