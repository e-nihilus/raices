CREATE TABLE IF NOT EXISTS media_permissions (
  id TEXT PRIMARY KEY,
  conversation_id TEXT UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
  document_id TEXT UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
  manager TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  policy TEXT NOT NULL DEFAULT 'archive' CHECK(policy IN ('archive','include','exclude')),
  tags TEXT NOT NULL DEFAULT '[]',
  subjects TEXT NOT NULL DEFAULT '[]',
  CHECK ((conversation_id IS NULL) <> (document_id IS NULL))
);
CREATE TABLE IF NOT EXISTS private_stories (
  user_id TEXT NOT NULL,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  selection TEXT NOT NULL,
  reviewed TEXT,
  PRIMARY KEY(user_id,person_id)
);
ALTER TABLE media_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE private_stories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON media_permissions,private_stories FROM anon,authenticated;
