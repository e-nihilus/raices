CREATE TABLE IF NOT EXISTS public.person_alias_info (
  person_id TEXT PRIMARY KEY REFERENCES public.people(id) ON DELETE CASCADE,
  details TEXT NOT NULL
);
ALTER TABLE public.person_alias_info ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.person_alias_info FROM anon, authenticated;
