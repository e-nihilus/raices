CREATE TABLE IF NOT EXISTS public.voice_tree_sessions (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  changes TEXT NOT NULL,
  created_at TEXT NOT NULL,
  undone INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS voice_tree_owner ON public.voice_tree_sessions(family_id,user_id,created_at);
ALTER TABLE public.voice_tree_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.voice_tree_sessions FROM anon, authenticated;
