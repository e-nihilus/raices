CREATE TABLE IF NOT EXISTS public.person_birthdays (
  person_id TEXT PRIMARY KEY REFERENCES public.people(id) ON DELETE CASCADE,
  birth_date DATE NOT NULL
);
ALTER TABLE public.person_birthdays ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.person_birthdays FROM anon, authenticated;
