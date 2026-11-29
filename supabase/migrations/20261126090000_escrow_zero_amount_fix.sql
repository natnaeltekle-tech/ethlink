-- ════════════════════════════════════════════════════════════════════════════
-- Escrow fix — 2026-11-26. Idempotent.
-- 1. A 0 ETB booking (free / test) wrote 0-amount ledger rows, which the ledger
--    rejects (amounts must be > 0), so releasing or refunding it failed.
--    Now 0 amounts are simply skipped: the booking still moves to released /
--    refunded, with no money movement recorded (there was none).
-- 2. The daily auto-release released everything in ONE transaction, so that one
--    booking blocked all others since 21 Nov. Now each booking is released on
--    its own: a problem booking is logged and skipped, the rest go through.
-- ════════════════════════════════════════════════════════════════════════════
BEGIN;

CREATE OR REPLACE FUNCTION public.post_booking_ledger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_seller uuid;
    v_ref text := NEW.id::text;
BEGIN
    IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.gross_amount_cents IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT s.user_id INTO v_seller FROM services s WHERE s.id = NEW.service_id;

    IF NEW.status = 'paid' AND OLD.status IN ('pending', 'confirmed') AND NEW.gross_amount_cents > 0 THEN
        INSERT INTO wallet_transactions (event_type, reference_id, user_id, booking_id, amount_cents, description)
        VALUES ('escrow_deposit', v_ref, NEW.user_id, NEW.id, NEW.gross_amount_cents, 'Customer payment held in escrow')
        ON CONFLICT (event_type, reference_id) DO NOTHING;
    END IF;

    IF NEW.status = 'completed' AND OLD.status IN ('paid', 'disputed') THEN
        IF coalesce(NEW.commission_amount_cents, 0) > 0 THEN
            INSERT INTO wallet_transactions (event_type, reference_id, user_id, booking_id, amount_cents, description)
            VALUES ('commission_earned', v_ref, NULL, NEW.id, NEW.commission_amount_cents, 'Platform commission')
            ON CONFLICT (event_type, reference_id) DO NOTHING;
        END IF;
        IF coalesce(NEW.seller_net_amount_cents, 0) > 0 THEN
            INSERT INTO wallet_transactions (event_type, reference_id, user_id, booking_id, amount_cents, description)
            VALUES ('seller_credit', v_ref, v_seller, NEW.id, NEW.seller_net_amount_cents, 'Escrow released to provider')
            ON CONFLICT (event_type, reference_id) DO NOTHING;
        END IF;
    END IF;

    IF NEW.status = 'refunded' AND OLD.status IN ('paid', 'disputed', 'completed') THEN
        IF OLD.status = 'completed' THEN
            -- Money was already released: reverse the provider credit and our commission.
            IF coalesce(NEW.seller_net_amount_cents, 0) > 0 THEN
                INSERT INTO wallet_transactions (event_type, reference_id, user_id, booking_id, amount_cents, description)
                VALUES ('seller_credit', v_ref || ':reversal', v_seller, NEW.id, -NEW.seller_net_amount_cents, 'Reversed: booking refunded')
                ON CONFLICT (event_type, reference_id) DO NOTHING;
            END IF;
            IF coalesce(NEW.commission_amount_cents, 0) > 0 THEN
                INSERT INTO wallet_transactions (event_type, reference_id, user_id, booking_id, amount_cents, description)
                VALUES ('commission_earned', v_ref || ':reversal', NULL, NEW.id, -NEW.commission_amount_cents, 'Reversed: booking refunded')
                ON CONFLICT (event_type, reference_id) DO NOTHING;
            END IF;
        END IF;
        IF NEW.gross_amount_cents > 0 THEN
            INSERT INTO wallet_transactions (event_type, reference_id, user_id, booking_id, amount_cents, description)
            VALUES ('refund_issued', v_ref, NEW.user_id, NEW.id, NEW.gross_amount_cents, 'Escrow refunded to customer')
            ON CONFLICT (event_type, reference_id) DO NOTHING;
        END IF;
    END IF;
    RETURN NEW;
END $$;

-- Release each due booking in its own sub-transaction: one failure can't block the batch.
CREATE OR REPLACE FUNCTION public.release_due_escrow(p_hours integer DEFAULT 48)
RETURNS SETOF uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
    FOR v_id IN
        SELECT id FROM bookings
         WHERE status = 'paid' AND escrow_status = 'held_in_escrow'
           AND date + make_interval(hours => p_hours) < now()
         ORDER BY date LIMIT 200
         FOR UPDATE SKIP LOCKED
    LOOP
        BEGIN
            UPDATE bookings SET status = 'completed' WHERE id = v_id;
            RETURN NEXT v_id;
        EXCEPTION WHEN others THEN
            RAISE WARNING 'release_due_escrow: booking % skipped: %', v_id, SQLERRM;
        END;
    END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.release_due_escrow(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_due_escrow(integer) TO service_role;

COMMIT;
