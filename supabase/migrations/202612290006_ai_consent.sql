-- Existing preferences are not evidence of permission to share with AI providers.
ALTER TABLE public.account_preferences
  ADD COLUMN IF NOT EXISTS ai_consent TEXT NOT NULL DEFAULT 'off',
  ADD COLUMN IF NOT EXISTS ai_consent_at TEXT,
  ALTER COLUMN auto_send SET DEFAULT 0;
UPDATE public.account_preferences SET auto_send=0 WHERE ai_consent <> 'v1';
