CREATE TABLE IF NOT EXISTS public.session_revocations (
  token_hash TEXT PRIMARY KEY REFERENCES public.app_sessions(token_hash) ON DELETE CASCADE,
  proof_hash TEXT NOT NULL UNIQUE
);
ALTER TABLE public.session_revocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_revocations FROM PUBLIC, anon, authenticated;
