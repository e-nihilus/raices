CREATE TABLE IF NOT EXISTS public.manual_relationships (id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES public.families(id) ON DELETE CASCADE, person_a TEXT NOT NULL REFERENCES public.people(id) ON DELETE CASCADE, person_b TEXT NOT NULL REFERENCES public.people(id) ON DELETE CASCADE, type TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS public.family_reference_people (family_id TEXT NOT NULL REFERENCES public.families(id) ON DELETE CASCADE, user_id TEXT NOT NULL, person_id TEXT NOT NULL REFERENCES public.people(id) ON DELETE CASCADE, PRIMARY KEY(family_id,user_id));
CREATE TABLE IF NOT EXISTS public.conversation_pending_people (person_id TEXT PRIMARY KEY REFERENCES public.people(id) ON DELETE CASCADE, conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE);
ALTER TABLE public.manual_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_reference_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_pending_people ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.manual_relationships, public.family_reference_people, public.conversation_pending_people FROM anon, authenticated;
