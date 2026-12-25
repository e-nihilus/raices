CREATE TABLE IF NOT EXISTS public.voice_profiles (
  family_id TEXT NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role='owner'),
  model TEXT NOT NULL,
  encrypted TEXT NOT NULL,
  version TEXT NOT NULL,
  consent_at TEXT NOT NULL,
  PRIMARY KEY (family_id,user_id,person_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS voice_owner ON public.voice_profiles(family_id,user_id) WHERE role='owner';
ALTER TABLE public.voice_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.voice_profiles FROM PUBLIC, anon, authenticated;
