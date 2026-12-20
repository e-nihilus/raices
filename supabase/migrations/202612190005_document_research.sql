-- Keep the original label even when several mentions converge on one profile.
CREATE TABLE IF NOT EXISTS document_detections (
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  detection_id TEXT NOT NULL,
  original_name TEXT NOT NULL,
  target_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  decision TEXT NOT NULL CHECK(decision IN ('baseline','pending','matched','linked','merged')),
  PRIMARY KEY(document_id,detection_id)
);
CREATE INDEX IF NOT EXISTS document_detection_target ON document_detections(target_id);
INSERT INTO document_detections(document_id,detection_id,original_name,target_id,decision)
SELECT dp.document_id,p.id,p.name,p.id,'baseline'
FROM document_people dp JOIN people p ON p.id=dp.person_id JOIN documents d ON d.id=dp.document_id AND d.family_id=p.family_id
WHERE NOT EXISTS (SELECT 1 FROM document_detections t WHERE t.document_id=dp.document_id AND t.target_id=p.id)
ON CONFLICT DO NOTHING;

-- One decision per cited result and revision. Never creates a family link.
CREATE TABLE IF NOT EXISTS source_reviews (
  search_id TEXT NOT NULL REFERENCES person_source_searches(id) ON DELETE CASCADE,
  citation_index INTEGER NOT NULL CHECK(citation_index>=0),
  revision INTEGER NOT NULL,
  reviewer TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('pending','rejected','accepted')),
  note TEXT NOT NULL,
  claim_kind TEXT,
  claim_id TEXT,
  stamp TEXT,
  PRIMARY KEY(search_id,citation_index,revision)
);
CREATE TABLE IF NOT EXISTS document_exclusions (
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('person','relation')),
  ordinal INTEGER NOT NULL,
  label TEXT NOT NULL,
  reason TEXT NOT NULL,
  PRIMARY KEY(document_id,kind,ordinal)
);
ALTER TABLE document_exclusions ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_detections ENABLE ROW LEVEL SECURITY;
ALTER TABLE source_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON document_detections,document_exclusions,source_reviews FROM anon, authenticated;
