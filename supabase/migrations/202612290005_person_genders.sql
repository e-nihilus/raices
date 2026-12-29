CREATE TABLE IF NOT EXISTS public.person_genders (
  person_id TEXT PRIMARY KEY REFERENCES public.people(id) ON DELETE CASCADE,
  gender TEXT NOT NULL CHECK (gender IN ('female', 'male', 'nonbinary', 'unspecified'))
);
ALTER TABLE public.person_genders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.person_genders FROM anon, authenticated;
