CREATE TABLE IF NOT EXISTS public.account_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.app_users(id) ON DELETE CASCADE,
  recording_mode TEXT NOT NULL DEFAULT 'listen' CHECK (recording_mode IN ('listen','interview')),
  silence_seconds INTEGER NOT NULL DEFAULT 8 CHECK (silence_seconds IN (8,15)),
  auto_send INTEGER NOT NULL DEFAULT 1 CHECK (auto_send IN (0,1)),
  summary_style TEXT NOT NULL DEFAULT 'standard' CHECK (summary_style IN ('brief','standard','detailed')),
  tree_view TEXT NOT NULL DEFAULT 'auto' CHECK (tree_view IN ('auto','reference','fit')),
  inferred_names INTEGER NOT NULL DEFAULT 1 CHECK (inferred_names IN (0,1)),
  kinship_labels INTEGER NOT NULL DEFAULT 1 CHECK (kinship_labels IN (0,1))
);
ALTER TABLE public.account_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_preferences FROM PUBLIC, anon, authenticated;
