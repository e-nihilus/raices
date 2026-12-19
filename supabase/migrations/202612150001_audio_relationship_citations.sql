SET LOCAL search_path = public;
CREATE TABLE IF NOT EXISTS audio_relationship_citations (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  anchor_id TEXT NOT NULL,
  reversed INTEGER NOT NULL CHECK (reversed IN (0,1)),
  type TEXT NOT NULL,
  UNIQUE (claim_id, anchor_id, reversed, type)
);
CREATE INDEX IF NOT EXISTS audio_relationship_citations_anchor ON audio_relationship_citations(anchor_id);
CREATE OR REPLACE VIEW audio_relationship_assertions WITH (security_invoker = true) AS
SELECT id,family_id,person_a,person_b,type,claim_id,id AS anchor_id FROM relationships
UNION ALL
SELECT c.id,a.family_id,
  CASE WHEN c.reversed=1 THEN a.person_b ELSE a.person_a END,
  CASE WHEN c.reversed=1 THEN a.person_a ELSE a.person_b END,
  c.type,c.claim_id,c.anchor_id
FROM audio_relationship_citations c
JOIN (
  SELECT id,family_id,person_a,person_b FROM relationships
  UNION ALL SELECT id,family_id,person_a,person_b FROM manual_relationships
  UNION ALL SELECT id,family_id,person_a,person_b FROM document_relationships
) a ON a.id=c.anchor_id;
ALTER TABLE audio_relationship_citations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON audio_relationship_citations, audio_relationship_assertions FROM anon, authenticated;
