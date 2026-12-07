BEGIN;

ALTER TABLE booking_private.requests
    ADD COLUMN IF NOT EXISTS booking_number integer GENERATED ALWAYS AS IDENTITY;

CREATE UNIQUE INDEX IF NOT EXISTS requests_booking_number_key
    ON booking_private.requests (booking_number);

COMMIT;
