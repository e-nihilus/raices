CREATE TABLE IF NOT EXISTS audio_progress (
  conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  transcript TEXT NOT NULL,
  facts TEXT
);
CREATE TABLE IF NOT EXISTS interview_originals (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK(position > 0),
  audio_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  transcript TEXT,
  PRIMARY KEY(conversation_id,position)
);
CREATE TABLE IF NOT EXISTS interview_comparisons (
  conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  report TEXT NOT NULL
);
ALTER TABLE audio_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE interview_originals ENABLE ROW LEVEL SECURITY;
ALTER TABLE interview_comparisons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON audio_progress, interview_originals, interview_comparisons FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS audio_link_blocks (
  claim_id TEXT PRIMARY KEY REFERENCES claims(id) ON DELETE CASCADE,
  reason TEXT NOT NULL
);
ALTER TABLE audio_link_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON audio_link_blocks FROM anon, authenticated;
