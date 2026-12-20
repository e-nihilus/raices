CREATE TABLE IF NOT EXISTS conversation_participants (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  PRIMARY KEY(conversation_id, person_id)
);
CREATE TABLE IF NOT EXISTS segment_speakers (
  segment_id TEXT PRIMARY KEY REFERENCES segments(id) ON DELETE CASCADE,
  person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  inherit INTEGER NOT NULL CHECK(inherit IN (0,1)),
  revision INTEGER NOT NULL,
  changed_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS summary_revisions (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  previous_summary TEXT NOT NULL,
  accepted_summary TEXT NOT NULL,
  evidence TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(conversation_id, revision)
);
ALTER TABLE conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE segment_speakers ENABLE ROW LEVEL SECURITY;
ALTER TABLE summary_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON conversation_participants, segment_speakers, summary_revisions FROM anon, authenticated;
