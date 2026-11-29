-- ════════════════════════════════════════════════════════════════════════════
-- Saved services (♥) — 2026-11-25. Idempotent. The table already exists in
-- production; this records it in the repo and hardens it:
--   • deleting an account removes that user's saved services (ON DELETE CASCADE)
--   • created_at always set; one row per (user, service)
--   • access: signed-in users read/add/remove only their own rows
-- ════════════════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS public.favorites (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Existing table: user FK without cascade → recreate with cascade
ALTER TABLE public.favorites DROP CONSTRAINT IF EXISTS favorites_user_id_fkey;
ALTER TABLE public.favorites ADD CONSTRAINT favorites_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

UPDATE public.favorites SET created_at = now() WHERE created_at IS NULL;
ALTER TABLE public.favorites ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.favorites ALTER COLUMN created_at SET NOT NULL;

-- One row per (user, service): drop accidental duplicates, then enforce
DELETE FROM public.favorites f USING public.favorites g
 WHERE f.user_id = g.user_id AND f.service_id = g.service_id AND f.ctid > g.ctid;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.favorites'::regclass AND contype = 'u'
                   AND pg_get_constraintdef(oid) = 'UNIQUE (user_id, service_id)') THEN
        ALTER TABLE public.favorites ADD CONSTRAINT favorites_user_id_service_id_key UNIQUE (user_id, service_id);
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_favorites_user_created ON public.favorites (user_id, created_at DESC);

ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.favorites FROM anon;
GRANT SELECT, INSERT, DELETE ON public.favorites TO authenticated;
DROP POLICY IF EXISTS "Users can view own favorites" ON public.favorites;
DROP POLICY IF EXISTS "Users can add favorites" ON public.favorites;
DROP POLICY IF EXISTS "Users can remove favorites" ON public.favorites;
CREATE POLICY "Users can view own favorites" ON public.favorites FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can add favorites" ON public.favorites FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can remove favorites" ON public.favorites FOR DELETE TO authenticated USING (auth.uid() = user_id);

COMMIT;
