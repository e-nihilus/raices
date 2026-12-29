-- An opaque receipt survives account removal so offline devices can distinguish
-- deletion from an expired session. No account identifier survives deletion.
CREATE TABLE IF NOT EXISTS public.deletion_receipts (
  receipt UUID PRIMARY KEY,
  user_id UUID UNIQUE REFERENCES public.app_users(id) ON DELETE SET NULL
);
ALTER TABLE public.deletion_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deletion_receipts FROM PUBLIC, anon, authenticated;
