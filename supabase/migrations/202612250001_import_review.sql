CREATE TABLE IF NOT EXISTS document_context (
 document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
 author TEXT NOT NULL,
 perspective_id TEXT REFERENCES people(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS document_approvals (
 claim_id TEXT PRIMARY KEY REFERENCES document_claims(id) ON DELETE CASCADE,
 previous TEXT NOT NULL
);
ALTER TABLE document_context ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON document_context,document_approvals FROM anon,authenticated;
