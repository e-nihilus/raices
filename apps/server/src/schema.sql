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

BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS conversation_speakers (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  speaker TEXT NOT NULL,
  person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
  revision INTEGER NOT NULL,
  changed_by TEXT NOT NULL,
  PRIMARY KEY(conversation_id,speaker)
);
CREATE INDEX IF NOT EXISTS speaker_person ON conversation_speakers(person_id);

CREATE TABLE IF NOT EXISTS source_segments (
  id TEXT PRIMARY KEY REFERENCES segments(id) ON DELETE CASCADE,
  text TEXT NOT NULL, speaker TEXT, start_time REAL NOT NULL, end_time REAL NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('baseline','capture'))
);
INSERT INTO source_segments (id, text, speaker, start_time, end_time, origin)
SELECT id, text, speaker, start_time, end_time, 'baseline' FROM segments WHERE 1=1
ON CONFLICT(id) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS capture_segments_0 AFTER INSERT ON segments
BEGIN
  INSERT INTO source_segments (id, text, speaker, start_time, end_time, origin) VALUES (NEW.id, NEW.text, NEW.speaker, NEW.start_time, NEW.end_time, 'capture') ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS protect_source_segments BEFORE UPDATE ON source_segments
BEGIN
  SELECT RAISE(ABORT, 'Fuente protegida');
END;

CREATE TABLE IF NOT EXISTS source_claims (
  id TEXT PRIMARY KEY REFERENCES claims(id) ON DELETE CASCADE,
  quote TEXT NOT NULL, statement TEXT NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('baseline','capture'))
);
INSERT INTO source_claims (id, quote, statement, origin)
SELECT id, quote, statement, 'baseline' FROM claims WHERE 1=1
ON CONFLICT(id) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS capture_claims_0 AFTER INSERT ON claims
BEGIN
  INSERT INTO source_claims (id, quote, statement, origin) VALUES (NEW.id, NEW.quote, NEW.statement, 'capture') ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS protect_source_claims BEFORE UPDATE ON source_claims
BEGIN
  SELECT RAISE(ABORT, 'Fuente protegida');
END;

CREATE TABLE IF NOT EXISTS source_document_claims (
  id TEXT PRIMARY KEY REFERENCES document_claims(id) ON DELETE CASCADE,
  quote TEXT NOT NULL, statement TEXT NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('baseline','capture'))
);
INSERT INTO source_document_claims (id, quote, statement, origin)
SELECT id, quote, statement, 'baseline' FROM document_claims WHERE 1=1
ON CONFLICT(id) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS capture_document_claims_0 AFTER INSERT ON document_claims
BEGIN
  INSERT INTO source_document_claims (id, quote, statement, origin) VALUES (NEW.id, NEW.quote, NEW.statement, 'capture') ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS protect_source_document_claims BEFORE UPDATE ON source_document_claims
BEGIN
  SELECT RAISE(ABORT, 'Fuente protegida');
END;

CREATE TABLE IF NOT EXISTS source_documents (
  id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  extracted_text TEXT NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('baseline','capture'))
);
INSERT INTO source_documents (id, extracted_text, origin)
SELECT id, extracted_text, 'baseline' FROM documents WHERE extracted_text <> ''
ON CONFLICT(id) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS capture_documents_0 AFTER INSERT ON documents WHEN (NEW.extracted_text <> '')
BEGIN
  INSERT INTO source_documents (id, extracted_text, origin) VALUES (NEW.id, NEW.extracted_text, 'capture') ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS capture_documents_1 AFTER UPDATE OF extracted_text ON documents WHEN (NEW.extracted_text <> '')
BEGIN
  INSERT INTO source_documents (id, extracted_text, origin) VALUES (NEW.id, NEW.extracted_text, 'capture') ON CONFLICT(id) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS protect_source_documents BEFORE UPDATE ON source_documents
BEGIN
  SELECT RAISE(ABORT, 'Fuente protegida');
END;
COMMIT;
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
CREATE TABLE IF NOT EXISTS audio_link_blocks (
  claim_id TEXT PRIMARY KEY REFERENCES claims(id) ON DELETE CASCADE,
  reason TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_passages (
  claim_id TEXT PRIMARY KEY REFERENCES document_claims(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  passages TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_fingerprints (
  document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  digest TEXT NOT NULL
);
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

CREATE TABLE IF NOT EXISTS person_genders (
  person_id TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  gender TEXT NOT NULL CHECK (gender IN ('female', 'male', 'nonbinary', 'unspecified'))
);

CREATE TABLE IF NOT EXISTS person_birthdays (
  person_id TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  birth_date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS account_avatars (
  user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  jpeg TEXT NOT NULL CHECK (length(jpeg) BETWEEN 1 AND 262144)
);

-- Existing sessions remain valid and acquire a label on their next request.
CREATE TABLE IF NOT EXISTS session_activity (
  token_hash TEXT PRIMARY KEY REFERENCES app_sessions(token_hash) ON DELETE CASCADE,
  device TEXT NOT NULL,
  last_seen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS account_recovery (
  user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  issued_at TEXT NOT NULL
);
-- Storage deletion can be retried after the account transaction commits.
CREATE TABLE IF NOT EXISTS account_file_cleanup (
  kind TEXT NOT NULL CHECK(kind IN ('audio','document')),
  path TEXT NOT NULL,
  retry_at TEXT NOT NULL,
  PRIMARY KEY(kind,path)
);
CREATE TABLE IF NOT EXISTS account_identities (
  user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE CHECK(email = lower(trim(email))),
  google_sub TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS email_challenges (
  challenge TEXT PRIMARY KEY,
  user_id TEXT REFERENCES app_users(id) ON DELETE CASCADE,
  digest TEXT NOT NULL,
  issued_at BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS account_preferences (
  user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  recording_mode TEXT NOT NULL DEFAULT 'listen' CHECK (recording_mode IN ('listen','interview')),
  silence_seconds INTEGER NOT NULL DEFAULT 8 CHECK (silence_seconds IN (8,15)),
  ai_consent TEXT NOT NULL DEFAULT 'off',
  ai_consent_at TEXT,
  auto_send INTEGER NOT NULL DEFAULT 0 CHECK (auto_send IN (0,1)),
  summary_style TEXT NOT NULL DEFAULT 'standard' CHECK (summary_style IN ('brief','standard','detailed')),
  tree_view TEXT NOT NULL DEFAULT 'auto' CHECK (tree_view IN ('auto','reference','fit')),
  inferred_names INTEGER NOT NULL DEFAULT 1 CHECK (inferred_names IN (0,1)),
  kinship_labels INTEGER NOT NULL DEFAULT 1 CHECK (kinship_labels IN (0,1))
);
CREATE TABLE IF NOT EXISTS document_context (
 document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
 author TEXT NOT NULL,
 approximate_date TEXT,
 perspective_id TEXT REFERENCES people(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS document_approvals (
 claim_id TEXT PRIMARY KEY REFERENCES document_claims(id) ON DELETE CASCADE,
 previous TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS voice_profiles (
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role='owner'),
  model TEXT NOT NULL,
  encrypted TEXT NOT NULL,
  version TEXT NOT NULL,
  consent_at TEXT NOT NULL,
  PRIMARY KEY (family_id,user_id,person_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS voice_owner ON voice_profiles(family_id,user_id) WHERE role='owner';

CREATE TABLE IF NOT EXISTS tree_rebuilds (
  conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('queued','running','done','failed')),
  token TEXT NOT NULL,
  lease_until TEXT,
  fingerprint TEXT,
  dismissed TEXT NOT NULL DEFAULT '[]',
  proposals TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS tree_rebuild_status ON tree_rebuilds(status,lease_until);

CREATE TABLE IF NOT EXISTS deletion_receipts (
  receipt TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS session_revocations (
  token_hash TEXT PRIMARY KEY REFERENCES app_sessions(token_hash) ON DELETE CASCADE,
  proof_hash TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS ai_reservations (
  operation TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  period BIGINT NOT NULL,
  lease BIGINT NOT NULL,
  micros BIGINT NOT NULL,
  seconds BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_period_owner ON ai_reservations(period,owner);
CREATE INDEX IF NOT EXISTS ai_lease ON ai_reservations(lease);

CREATE TABLE IF NOT EXISTS person_alias_info (
  person_id TEXT PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
  details TEXT NOT NULL
);
