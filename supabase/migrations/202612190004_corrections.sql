CREATE TABLE IF NOT EXISTS correction_history (
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  author_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  scope TEXT NOT NULL,
  reason TEXT NOT NULL,
  changes TEXT NOT NULL,
  undo_of INTEGER,
  PRIMARY KEY (family_id, version),
  UNIQUE (family_id, undo_of)
);
CREATE TABLE IF NOT EXISTS evidence_reviews (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  audio_claim TEXT UNIQUE REFERENCES claims(id) ON DELETE CASCADE,
  document_claim TEXT UNIQUE REFERENCES document_claims(id) ON DELETE CASCADE,
  annotation TEXT NOT NULL,
  CHECK ((audio_claim IS NULL) <> (document_claim IS NULL))
);
CREATE INDEX IF NOT EXISTS evidence_reviews_family ON evidence_reviews(family_id);
ALTER TABLE correction_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON correction_history, evidence_reviews FROM anon, authenticated;
