ALTER TABLE public.account_preferences ADD COLUMN IF NOT EXISTS keep_audio INTEGER NOT NULL DEFAULT 1 CHECK (keep_audio IN (0,1));
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS keep_audio INTEGER NOT NULL DEFAULT 1 CHECK (keep_audio IN (0,1));
CREATE TABLE IF NOT EXISTS tree_rebuilds (
  conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('queued','running','done','failed')),
  token TEXT NOT NULL,
  lease_until TEXT,
  fingerprint TEXT,
  dismissed TEXT NOT NULL DEFAULT '[]',
  proposals TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS tree_rebuild_status ON tree_rebuilds(status,lease_until);
ALTER TABLE public.tree_rebuilds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tree_rebuilds FROM PUBLIC, anon, authenticated;
