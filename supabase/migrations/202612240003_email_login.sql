CREATE TABLE IF NOT EXISTS public.account_identities (
  user_id UUID PRIMARY KEY REFERENCES public.app_users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE CHECK(email = lower(trim(email))),
  google_sub TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS public.email_challenges (
  challenge TEXT PRIMARY KEY,
  user_id UUID REFERENCES public.app_users(id) ON DELETE CASCADE,
  digest TEXT NOT NULL,
  issued_at BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE public.account_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_identities, public.email_challenges FROM PUBLIC, anon, authenticated;
