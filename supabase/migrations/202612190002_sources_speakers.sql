SET LOCAL search_path = public;
LOCK TABLE segments, claims, documents, document_claims IN SHARE ROW EXCLUSIVE MODE;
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
CREATE OR REPLACE FUNCTION public.capture_segments() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO source_segments (id, text, speaker, start_time, end_time, origin) VALUES (NEW.id, NEW.text, NEW.speaker, NEW.start_time, NEW.end_time, 'capture') ON CONFLICT(id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER capture_segments AFTER INSERT ON segments
FOR EACH ROW EXECUTE FUNCTION public.capture_segments();

CREATE TABLE IF NOT EXISTS source_claims (
  id TEXT PRIMARY KEY REFERENCES claims(id) ON DELETE CASCADE,
  quote TEXT NOT NULL, statement TEXT NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('baseline','capture'))
);
INSERT INTO source_claims (id, quote, statement, origin)
SELECT id, quote, statement, 'baseline' FROM claims WHERE 1=1
ON CONFLICT(id) DO NOTHING;
CREATE OR REPLACE FUNCTION public.capture_claims() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO source_claims (id, quote, statement, origin) VALUES (NEW.id, NEW.quote, NEW.statement, 'capture') ON CONFLICT(id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER capture_claims AFTER INSERT ON claims
FOR EACH ROW EXECUTE FUNCTION public.capture_claims();

CREATE TABLE IF NOT EXISTS source_document_claims (
  id TEXT PRIMARY KEY REFERENCES document_claims(id) ON DELETE CASCADE,
  quote TEXT NOT NULL, statement TEXT NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('baseline','capture'))
);
INSERT INTO source_document_claims (id, quote, statement, origin)
SELECT id, quote, statement, 'baseline' FROM document_claims WHERE 1=1
ON CONFLICT(id) DO NOTHING;
CREATE OR REPLACE FUNCTION public.capture_document_claims() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO source_document_claims (id, quote, statement, origin) VALUES (NEW.id, NEW.quote, NEW.statement, 'capture') ON CONFLICT(id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER capture_document_claims AFTER INSERT ON document_claims
FOR EACH ROW EXECUTE FUNCTION public.capture_document_claims();

CREATE TABLE IF NOT EXISTS source_documents (
  id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  extracted_text TEXT NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('baseline','capture'))
);
INSERT INTO source_documents (id, extracted_text, origin)
SELECT id, extracted_text, 'baseline' FROM documents WHERE extracted_text <> ''
ON CONFLICT(id) DO NOTHING;
CREATE OR REPLACE FUNCTION public.capture_documents() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO source_documents (id, extracted_text, origin) VALUES (NEW.id, NEW.extracted_text, 'capture') ON CONFLICT(id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER capture_documents AFTER INSERT OR UPDATE OF extracted_text ON documents
FOR EACH ROW WHEN (NEW.extracted_text <> '') EXECUTE FUNCTION public.capture_documents();

CREATE OR REPLACE FUNCTION public.protect_source() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Fuente protegida';
END;
$$;
ALTER TABLE conversation_speakers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON conversation_speakers FROM anon, authenticated;
ALTER TABLE source_segments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON source_segments FROM anon, authenticated;
CREATE OR REPLACE TRIGGER protect_source_segments BEFORE UPDATE ON source_segments FOR EACH ROW EXECUTE FUNCTION public.protect_source();
ALTER TABLE source_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON source_claims FROM anon, authenticated;
CREATE OR REPLACE TRIGGER protect_source_claims BEFORE UPDATE ON source_claims FOR EACH ROW EXECUTE FUNCTION public.protect_source();
ALTER TABLE source_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON source_documents FROM anon, authenticated;
CREATE OR REPLACE TRIGGER protect_source_documents BEFORE UPDATE ON source_documents FOR EACH ROW EXECUTE FUNCTION public.protect_source();
ALTER TABLE source_document_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON source_document_claims FROM anon, authenticated;
CREATE OR REPLACE TRIGGER protect_source_document_claims BEFORE UPDATE ON source_document_claims FOR EACH ROW EXECUTE FUNCTION public.protect_source();
