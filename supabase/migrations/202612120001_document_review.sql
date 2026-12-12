CREATE TABLE IF NOT EXISTS public.document_pending_people (person_id TEXT PRIMARY KEY REFERENCES public.people(id) ON DELETE CASCADE);
ALTER TABLE public.document_pending_people ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_pending_people FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS public.document_review_archives (document_id TEXT PRIMARY KEY REFERENCES public.documents(id) ON DELETE CASCADE, payload TEXT NOT NULL);
ALTER TABLE public.document_review_archives ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_review_archives FROM anon, authenticated;
