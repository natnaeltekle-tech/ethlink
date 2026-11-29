-- ════════════════════════════════════════════════════════════════════════════
-- Multi-photo listings — 2026-11-24. Idempotent; keeps every existing photo.
--   • gallery (text[]) becomes the single source of truth for listing photos
--   • legacy rows: gallery ← images, else ← [image_url]
--   • at most 8 photos; image_url always = gallery[1] (the cover)
--   • service-images bucket: 5 MB per file, JPEG / PNG / WebP only
-- The legacy `images` column stays for safety but the app no longer reads it.
-- ════════════════════════════════════════════════════════════════════════════
BEGIN;

-- Clean a photo list: drop blanks, keep order, remove duplicates, max 8.
CREATE OR REPLACE FUNCTION public.clean_photo_list(p text[])
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
    SELECT coalesce(array_agg(u ORDER BY first_pos), '{}')
    FROM (
        SELECT u, min(pos) AS first_pos
        FROM unnest(coalesce(p, '{}')) WITH ORDINALITY AS t(u, pos)
        WHERE nullif(btrim(u), '') IS NOT NULL
        GROUP BY u
        ORDER BY min(pos)
        LIMIT 8
    ) x
$$;

-- 1. Backfill legacy listings (before the trigger exists, so nothing else changes)
UPDATE public.services SET gallery = public.clean_photo_list(images)
 WHERE cardinality(public.clean_photo_list(gallery)) = 0
   AND cardinality(public.clean_photo_list(images)) > 0;
UPDATE public.services SET gallery = ARRAY[btrim(image_url)]
 WHERE cardinality(public.clean_photo_list(gallery)) = 0
   AND nullif(btrim(image_url), '') IS NOT NULL;
UPDATE public.services SET gallery = public.clean_photo_list(gallery)
 WHERE gallery IS DISTINCT FROM public.clean_photo_list(gallery) AND cardinality(public.clean_photo_list(gallery)) > 0;
UPDATE public.services SET image_url = gallery[1]
 WHERE cardinality(gallery) > 0 AND image_url IS DISTINCT FROM gallery[1];

-- 2. At most 8 photos
ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_gallery_max_8;
ALTER TABLE public.services ADD CONSTRAINT services_gallery_max_8
    CHECK (gallery IS NULL OR cardinality(gallery) <= 8);

-- 3. Keep the cover in sync, whichever field a client writes
CREATE OR REPLACE FUNCTION public.sync_service_cover()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.gallery := public.clean_photo_list(NEW.gallery);
    IF cardinality(NEW.gallery) = 0 THEN
        -- Older code paths that only set image_url still get a one-photo gallery
        IF nullif(btrim(NEW.image_url), '') IS NOT NULL
           AND (TG_OP = 'INSERT' OR NEW.image_url IS DISTINCT FROM OLD.image_url OR cardinality(coalesce(OLD.gallery, '{}')) = 0) THEN
            NEW.gallery := ARRAY[btrim(NEW.image_url)];
        ELSE
            NEW.image_url := NULL;
        END IF;
    END IF;
    IF cardinality(NEW.gallery) > 0 THEN
        NEW.image_url := NEW.gallery[1];
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_service_cover ON public.services;
CREATE TRIGGER sync_service_cover
    BEFORE INSERT OR UPDATE OF gallery, image_url ON public.services
    FOR EACH ROW EXECUTE FUNCTION public.sync_service_cover();

-- 4. Storage limits (avatars use this bucket too; the app always uploads JPEG)
-- If this project blocks SQL changes to storage tables, everything above still
-- applies; set the same limits in Dashboard → Storage → service-images → Edit bucket.
DO $$
BEGIN
    UPDATE storage.buckets
       SET file_size_limit = 5242880,
           allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
     WHERE id = 'service-images';
EXCEPTION WHEN others THEN
    RAISE NOTICE 'Could not update the service-images bucket via SQL (%). Set 5 MB + image/jpeg, image/png, image/webp in Dashboard → Storage.', SQLERRM;
END $$;

COMMIT;
