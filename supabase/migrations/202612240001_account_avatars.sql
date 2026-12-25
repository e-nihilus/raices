-- Private thumbnails. Never joined to account search or shared trees.
CREATE TABLE IF NOT EXISTS public.account_avatars (
  user_id UUID PRIMARY KEY REFERENCES public.app_users(id) ON DELETE CASCADE,
  jpeg TEXT NOT NULL CHECK (length(jpeg) BETWEEN 1 AND 262144)
);
ALTER TABLE public.account_avatars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_avatars FROM PUBLIC, anon, authenticated;
