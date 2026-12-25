-- Existing sessions remain valid and acquire a label on their next request.
CREATE TABLE IF NOT EXISTS public.session_activity (
  token_hash TEXT PRIMARY KEY REFERENCES public.app_sessions(token_hash) ON DELETE CASCADE,
  device TEXT NOT NULL,
  last_seen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS public.account_recovery (
  user_id UUID PRIMARY KEY REFERENCES public.app_users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  issued_at TEXT NOT NULL
);
-- Storage deletion can be retried after the account transaction commits.
CREATE TABLE IF NOT EXISTS public.account_file_cleanup (
  kind TEXT NOT NULL CHECK(kind IN ('audio','document')),
  path TEXT NOT NULL,
  retry_at TEXT NOT NULL,
  PRIMARY KEY(kind,path)
);
ALTER TABLE public.session_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_recovery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_file_cleanup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_activity,public.account_recovery,public.account_file_cleanup FROM PUBLIC,anon,authenticated;
