CREATE TABLE IF NOT EXISTS legacy_collections (
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  manager TEXT NOT NULL,
  delegate TEXT,
  revision INTEGER NOT NULL CHECK (revision > 0),
  pieces TEXT NOT NULL,
  proof TEXT,
  restored_at TEXT,
  PRIMARY KEY(person_id,manager)
);
ALTER TABLE legacy_collections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON legacy_collections FROM anon,authenticated;
