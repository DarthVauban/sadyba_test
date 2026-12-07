BEGIN;

ALTER TABLE booking_private.requests
    ADD COLUMN IF NOT EXISTS notification_claim_id uuid,
    ADD COLUMN IF NOT EXISTS notification_claimed_at timestamptz;

COMMIT;
