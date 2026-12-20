CREATE TABLE IF NOT EXISTS document_passages (
  claim_id TEXT PRIMARY KEY REFERENCES document_claims(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  passages TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_fingerprints (
  document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  digest TEXT NOT NULL
);
ALTER TABLE document_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_fingerprints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON document_passages, document_fingerprints FROM anon, authenticated;
