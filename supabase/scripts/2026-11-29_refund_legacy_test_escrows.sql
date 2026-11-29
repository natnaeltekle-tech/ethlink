-- ════════════════════════════════════════════════════════════════════════════
-- One-off clean-up — run AFTER migration 20261126090000_escrow_zero_amount_fix.sql
-- Marks the legacy TEST escrows (paid through the old simulation / manual-confirm
-- path in Dec 2025 – Jan 2026, never through Chapa) as refunded, so they never turn
-- into withdrawable provider balances. No real money was ever collected for them.
-- Effects: escrow_status → refunded, ledger gets matching refund_issued rows,
-- no notifications are sent. Only rows still 'paid' are touched, so it's safe to re-run.
-- ════════════════════════════════════════════════════════════════════════════
BEGIN;

UPDATE public.bookings
   SET status = 'refunded'
 WHERE status = 'paid'
   AND escrow_status = 'held_in_escrow'
   AND NOT EXISTS (SELECT 1 FROM public.payment_attempts a WHERE a.booking_id = bookings.id)  -- never paid via real checkout
   AND id IN (
       'ecb7d47d-98aa-48b6-b5f6-67937af30c0f',  -- 0 ETB (blocked the daily auto-release)
       'ced9585a-9078-4b5e-ab6b-8009162b5fc6',  -- 250 ETB
       '92ab45a9-4b4e-400e-9250-f19653b6153f',  -- 5,000 ETB
       'e13e217d-7de3-4007-bb17-ba791c30c094',  -- 100 ETB
       '095143cd-5d61-46f9-bc9e-0209a98e8015',  -- 100 ETB
       '518d8f85-e9f3-4ea8-986a-0c44878f3f95',  -- 40 ETB
       '03f07eb0-ac1f-4ecd-a78b-a181ce077749',  -- 250 ETB
       'cf150ec0-e4a9-4c63-bb23-2fdf8ea04a8a',  -- 250 ETB
       'f66bf8e2-d182-495f-b96b-bc3873a8737d'   -- 500 ETB
       -- OPTIONAL 10th legacy test booking (paid 2025-12-22 in the old simulation,
       -- service date 2026-12-22, would auto-release then). Uncomment to include:
       -- , 'bfe2b0cf-da1f-4004-9100-751fc7d1cd6f'  -- 500 ETB
   );

-- Check: should list the bookings above as refunded / refunded
SELECT id, status, escrow_status, gross_amount_cents / 100.0 AS etb
  FROM public.bookings
 WHERE id IN ('ecb7d47d-98aa-48b6-b5f6-67937af30c0f','ced9585a-9078-4b5e-ab6b-8009162b5fc6','92ab45a9-4b4e-400e-9250-f19653b6153f',
              'e13e217d-7de3-4007-bb17-ba791c30c094','095143cd-5d61-46f9-bc9e-0209a98e8015','518d8f85-e9f3-4ea8-986a-0c44878f3f95',
              '03f07eb0-ac1f-4ecd-a78b-a181ce077749','cf150ec0-e4a9-4c63-bb23-2fdf8ea04a8a','f66bf8e2-d182-495f-b96b-bc3873a8737d',
              'bfe2b0cf-da1f-4004-9100-751fc7d1cd6f')
 ORDER BY etb;

COMMIT;
