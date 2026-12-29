CREATE TABLE IF NOT EXISTS public.ai_reservations (
  operation TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  period BIGINT NOT NULL,
  lease BIGINT NOT NULL,
  micros BIGINT NOT NULL,
  seconds BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_period_owner ON public.ai_reservations(period,owner);
CREATE INDEX IF NOT EXISTS ai_lease ON public.ai_reservations(lease);
ALTER TABLE public.ai_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_reservations FROM PUBLIC, anon, authenticated;
