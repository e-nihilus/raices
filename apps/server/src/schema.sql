CREATE TABLE IF NOT EXISTS families (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS app_users (id TEXT PRIMARY KEY, username TEXT NOT NULL, username_key TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS app_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS app_sessions_user ON app_sessions(user_id);
CREATE TABLE IF NOT EXISTS app_family_members (family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE, PRIMARY KEY(family_id,user_id));
CREATE TABLE IF NOT EXISTS family_members (family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, user_id TEXT NOT NULL, PRIMARY KEY(family_id,user_id));
CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, title TEXT NOT NULL, created_at TEXT NOT NULL, duration REAL NOT NULL DEFAULT 0, status TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', error TEXT, audio_path TEXT NOT NULL, mime_type TEXT NOT NULL, bookmarks TEXT NOT NULL DEFAULT '[]', extraction TEXT);
CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, name TEXT NOT NULL, aliases TEXT NOT NULL DEFAULT '[]', candidate_ids TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS segments (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, start_time REAL NOT NULL, end_time REAL NOT NULL, text TEXT NOT NULL, speaker TEXT);
CREATE TABLE IF NOT EXISTS claims (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, person_id TEXT REFERENCES people(id) ON DELETE SET NULL, segment_id TEXT NOT NULL REFERENCES segments(id) ON DELETE CASCADE, quote TEXT NOT NULL, statement TEXT NOT NULL, certainty TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS relationships (id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, person_a TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, person_b TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, type TEXT NOT NULL, claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS manual_relationships (id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, person_a TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, person_b TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, type TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS family_reference_people (family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, user_id TEXT NOT NULL, person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, PRIMARY KEY(family_id,user_id));
CREATE TABLE IF NOT EXISTS conversation_pending_people (person_id TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, description TEXT NOT NULL, type TEXT NOT NULL, year INTEGER, place TEXT, certainty TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS event_people (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE, person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, PRIMARY KEY(event_id,person_id));
CREATE TABLE IF NOT EXISTS event_claims (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE, claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE, PRIMARY KEY(event_id,claim_id));
CREATE TABLE IF NOT EXISTS processing_jobs (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, available_at TEXT NOT NULL, lease_until TEXT, error TEXT);
CREATE INDEX IF NOT EXISTS conversations_family ON conversations(family_id,created_at);
CREATE INDEX IF NOT EXISTS people_family ON people(family_id);
CREATE INDEX IF NOT EXISTS segments_conversation ON segments(conversation_id,start_time);
CREATE INDEX IF NOT EXISTS claims_conversation ON claims(conversation_id);
CREATE INDEX IF NOT EXISTS events_conversation ON events(conversation_id);
CREATE INDEX IF NOT EXISTS jobs_pending ON processing_jobs(status,available_at);
CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, title TEXT NOT NULL, kind TEXT NOT NULL, file_name TEXT NOT NULL, mime_type TEXT NOT NULL, storage_path TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', summary TEXT NOT NULL DEFAULT '', extracted_text TEXT NOT NULL DEFAULT '', error TEXT);
CREATE TABLE IF NOT EXISTS document_people (document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, PRIMARY KEY(document_id,person_id));
CREATE TABLE IF NOT EXISTS document_pending_people (person_id TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS document_review_archives (document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS document_claims (id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, person_id TEXT REFERENCES people(id) ON DELETE SET NULL, quote TEXT NOT NULL, statement TEXT NOT NULL, certainty TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS document_relationships (id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, person_a TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, person_b TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, type TEXT NOT NULL, claim_id TEXT NOT NULL REFERENCES document_claims(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS document_events (id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, description TEXT NOT NULL, type TEXT NOT NULL, year INTEGER, place TEXT, certainty TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS document_event_people (event_id TEXT NOT NULL REFERENCES document_events(id) ON DELETE CASCADE, person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, PRIMARY KEY(event_id,person_id));
CREATE TABLE IF NOT EXISTS document_event_claims (event_id TEXT NOT NULL REFERENCES document_events(id) ON DELETE CASCADE, claim_id TEXT NOT NULL REFERENCES document_claims(id) ON DELETE CASCADE, PRIMARY KEY(event_id,claim_id));
CREATE TABLE IF NOT EXISTS document_processing_jobs (id TEXT PRIMARY KEY, document_id TEXT NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, available_at TEXT NOT NULL, lease_until TEXT, error TEXT);
CREATE INDEX IF NOT EXISTS documents_family ON documents(family_id,created_at);
CREATE INDEX IF NOT EXISTS document_jobs_pending ON document_processing_jobs(status,available_at);
CREATE TABLE IF NOT EXISTS person_source_searches (id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE, person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, query TEXT NOT NULL, result TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS person_source_searches_person ON person_source_searches(family_id,person_id,created_at);
CREATE TABLE IF NOT EXISTS account_profiles (user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE, first_name TEXT NOT NULL, surname1 TEXT NOT NULL, surname2 TEXT NOT NULL, discoverable INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS family_link_requests (id TEXT PRIMARY KEY, sender_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE, recipient_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE, person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, relationship TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shared_tree_people (user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE, person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, PRIMARY KEY(user_id,person_id));

CREATE TABLE IF NOT EXISTS audio_relationship_citations (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  anchor_id TEXT NOT NULL,
  reversed INTEGER NOT NULL CHECK (reversed IN (0,1)),
  type TEXT NOT NULL,
  UNIQUE (claim_id, anchor_id, reversed, type)
);
CREATE INDEX IF NOT EXISTS audio_relationship_citations_anchor ON audio_relationship_citations(anchor_id);
CREATE VIEW IF NOT EXISTS audio_relationship_assertions AS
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
CREATE TABLE IF NOT EXISTS voice_tree_sessions (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  changes TEXT NOT NULL,
  created_at TEXT NOT NULL,
  undone INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS voice_tree_owner ON voice_tree_sessions(family_id,user_id,created_at);
