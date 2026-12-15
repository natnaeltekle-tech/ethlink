-- Launch hardening (audit items C4–C6) + 7% commission + Chapa-only payments + verified refunds.
-- Review, then run once in the Supabase SQL editor. Safe to re-run.
--
--   1. Commission is 7% (700 bps) by default. Bookings already paid keep the rate
--      they were charged at; the new rate applies to every checkout started after this.
--   2. Chapa only: no cash / manual payment methods for new rows.
--   3. Refunds: refund_status flow (pending → refunded | failed). A booking only
--      becomes 'refunded' (and the ledger reversal is posted) once the refund is confirmed.
--   4. search_path pinned on 5 functions; EXECUTE revoked where nobody needs it.
--   5. Leftover tables _view_backups and notes dropped; service-images listing restricted.

BEGIN;

-- ── 1. Commission: 7% ───────────────────────────────────────────────────────
UPDATE public.commission_rules
   SET rate_bps = 700, note = 'Platform default: 7% on completed bookings', updated_at = now()
 WHERE scope = 'default';
INSERT INTO public.commission_rules (scope, rate_bps, note)
SELECT 'default', 700, 'Platform default: 7% on completed bookings'
WHERE NOT EXISTS (SELECT 1 FROM public.commission_rules WHERE scope = 'default');

-- vendor > category > default > 7%
CREATE OR REPLACE FUNCTION public.commission_bps_for(p_service uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT coalesce(
        (SELECT r.rate_bps FROM commission_rules r JOIN services s ON s.id = p_service WHERE r.scope = 'vendor' AND r.vendor_id = s.user_id),
        (SELECT r.rate_bps FROM commission_rules r JOIN services s ON s.id = p_service WHERE r.scope = 'category' AND r.category = s.category),
        (SELECT r.rate_bps FROM commission_rules r WHERE r.scope = 'default'),
        700)
$$;
REVOKE ALL ON FUNCTION public.commission_bps_for(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commission_bps_for(uuid) TO service_role;

-- ── 2. Chapa only ───────────────────────────────────────────────────────────
-- No booking or attempt uses these values today (checked before writing this file).
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_payment_method_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_payment_method_check
    CHECK (payment_method IS NULL OR payment_method IN ('telebirr', 'cbe', 'chapa', 'card', 'test'));
ALTER TABLE public.payment_attempts DROP CONSTRAINT IF EXISTS payment_attempts_provider_check;
ALTER TABLE public.payment_attempts ADD CONSTRAINT payment_attempts_provider_check
    CHECK (provider IN ('chapa', 'sandbox'));

-- ── 3. Refunds ──────────────────────────────────────────────────────────────
ALTER TABLE public.bookings
    ADD COLUMN IF NOT EXISTS refund_status text,
    ADD COLUMN IF NOT EXISTS refund_reference text,
    ADD COLUMN IF NOT EXISTS refund_provider_reference text,
    ADD COLUMN IF NOT EXISTS refund_requested_at timestamptz,
    ADD COLUMN IF NOT EXISTS refund_completed_at timestamptz,
    ADD COLUMN IF NOT EXISTS refund_failure_reason text;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_refund_status_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_refund_status_check CHECK (
    (refund_status IS NULL OR refund_status IN ('pending', 'refunded', 'failed'))
    AND (refund_reference IS NULL OR char_length(refund_reference) <= 50)
    AND (refund_provider_reference IS NULL OR char_length(refund_provider_reference) <= 120)
    AND (refund_failure_reason IS NULL OR char_length(refund_failure_reason) <= 300));
CREATE UNIQUE INDEX IF NOT EXISTS bookings_refund_reference_key ON public.bookings (refund_reference) WHERE refund_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS bookings_refund_pending_idx ON public.bookings (refund_requested_at) WHERE refund_status = 'pending';

-- Clients can never set refund fields, and while a refund is pending the booking can
-- only move to 'refunded' (blocks customer "complete", release_escrow, the 48h cron
-- and an admin release from paying the provider money that is being returned).
CREATE OR REPLACE FUNCTION public.guard_refund_state()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF coalesce(auth.role(), '') IN ('authenticated', 'anon') THEN
            NEW.refund_status := NULL; NEW.refund_reference := NULL; NEW.refund_provider_reference := NULL;
            NEW.refund_requested_at := NULL; NEW.refund_completed_at := NULL; NEW.refund_failure_reason := NULL;
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.refund_status = 'pending' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'refunded' THEN
        RAISE EXCEPTION 'REFUND_IN_PROGRESS: a refund is being processed for this booking' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_refund_state ON public.bookings;
CREATE TRIGGER guard_refund_state
    BEFORE INSERT OR UPDATE ON public.bookings
    FOR EACH ROW EXECUTE FUNCTION public.guard_refund_state();

-- Admin decided to refund: mark it pending (money stays held). Idempotent.
CREATE OR REPLACE FUNCTION public.begin_refund(p_booking uuid, p_reference text, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b bookings%ROWTYPE;
    v_provider text;
BEGIN
    SELECT * INTO b FROM bookings WHERE id = p_booking FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
    SELECT a.provider INTO v_provider FROM payment_attempts a
     WHERE a.booking_id = b.id AND a.status = 'succeeded' AND (b.tx_ref IS NULL OR a.tx_ref = b.tx_ref)
     ORDER BY a.paid_at DESC NULLS LAST LIMIT 1;

    IF b.status = 'refunded' THEN
        RETURN jsonb_build_object('status', 'already_refunded');
    END IF;
    IF b.refund_status = 'pending' THEN
        RETURN jsonb_build_object('status', 'in_progress', 'tx_ref', b.tx_ref, 'amount_cents', b.gross_amount_cents,
                                  'provider', v_provider, 'reference', b.refund_reference);
    END IF;
    IF b.status NOT IN ('paid', 'disputed') THEN RAISE EXCEPTION 'NOT_REFUNDABLE: %', b.status; END IF;
    IF p_reference IS NULL OR p_reference !~ '^RF[0-9a-z]{16}$' THEN RAISE EXCEPTION 'INVALID_REFERENCE'; END IF;

    UPDATE bookings SET
        refund_status = 'pending',
        refund_reference = p_reference,
        refund_provider_reference = NULL,
        refund_requested_at = now(),
        refund_completed_at = NULL,
        refund_failure_reason = NULL,
        dispute_reason = coalesce(nullif(btrim(dispute_reason), ''), left(p_reason, 1000)),
        dispute_resolution = 'refund_customer'
     WHERE id = p_booking;
    RETURN jsonb_build_object('status', 'started', 'tx_ref', b.tx_ref, 'amount_cents', b.gross_amount_cents,
                              'provider', v_provider, 'reference', p_reference);
END $$;

-- Refund outcome confirmed by Chapa (or a definite failure). Only then is the booking
-- 'refunded' and the ledger reversal posted (post_booking_ledger trigger). Idempotent.
CREATE OR REPLACE FUNCTION public.finalize_refund(p_booking uuid, p_success boolean, p_provider_reference text, p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b bookings%ROWTYPE;
BEGIN
    SELECT * INTO b FROM bookings WHERE id = p_booking FOR UPDATE;
    IF NOT FOUND THEN RETURN 'not_found'; END IF;
    IF b.status = 'refunded' THEN RETURN 'already_refunded'; END IF;
    IF b.refund_status IS DISTINCT FROM 'pending' THEN RETURN 'not_pending'; END IF;
    IF p_success THEN
        UPDATE bookings SET
            status = 'refunded',
            refund_status = 'refunded',
            refund_provider_reference = left(p_provider_reference, 120),
            refund_completed_at = now(),
            dispute_resolution = 'refund_customer',
            dispute_resolved_at = now()
         WHERE id = p_booking;
        RETURN 'refunded';
    END IF;
    UPDATE bookings SET refund_status = 'failed', refund_failure_reason = left(coalesce(p_reason, 'Refund failed'), 300)
     WHERE id = p_booking;
    RETURN 'failed';
END $$;

REVOKE ALL ON FUNCTION public.begin_refund(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_refund(uuid, boolean, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_refund(uuid, text, text), public.finalize_refund(uuid, boolean, text, text) TO service_role;

-- ── 4. search_path + EXECUTE grants (Supabase advisor) ─────────────────────
ALTER FUNCTION public.commission_cents(bigint, integer) SET search_path = '';
ALTER FUNCTION public.services_view_sd(uuid) SET search_path = public;
ALTER FUNCTION public.clean_photo_list(text[]) SET search_path = public;
ALTER FUNCTION public.wallet_transactions_immutable() SET search_path = public;
ALTER FUNCTION public.sync_service_cover() SET search_path = public;

-- Trigger functions run on their trigger regardless of EXECUTE; nobody should call them as RPCs.
REVOKE ALL ON FUNCTION public.lock_booking_quote() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_booking_disputed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_new_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.post_booking_ledger() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.post_legacy_booking_payout() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stamp_booking_payment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_booking_escrow() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_service_cover() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wallet_transactions_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_refund_state() FROM PUBLIC, anon, authenticated;
-- Only meaningful for a signed-in provider.
REVOKE ALL ON FUNCTION public.my_verification_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_verification_status() TO authenticated;
-- Kept for anon on purpose (used by public RLS policies / the public profile list):
--   is_verified_provider(uuid), has_booking_on_service(uuid), public_profile_rows()

-- ── 5. Leftovers + storage ──────────────────────────────────────────────────
DROP TABLE IF EXISTS public._view_backups;
DROP TABLE IF EXISTS public.notes;

-- Public URLs (/storage/v1/object/public/service-images/...) keep working without a
-- SELECT policy. Only signed-in owners may list / read their own folder through the API
-- (needed for their uploads with upsert and for removing their photos).
DROP POLICY IF EXISTS "Public Access" ON storage.objects;
DROP POLICY IF EXISTS "Portfolio: owners read own files" ON storage.objects;
CREATE POLICY "Portfolio: owners read own files" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'service-images' AND ((storage.foldername(name))[1] = auth.uid()::text OR owner = auth.uid()));

COMMIT;

-- Leftover empty bucket "service-images." (trailing dot). Supabase may block direct
-- deletes from storage tables; if this prints a notice, delete it in Dashboard → Storage.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'service-images.') THEN
        DELETE FROM storage.buckets WHERE id = 'service-images.';
    END IF;
EXCEPTION WHEN others THEN
    RAISE NOTICE 'Delete the "service-images." bucket from the dashboard: %', SQLERRM;
END $$;
