BEGIN;

ALTER TABLE booking_private.telegram_connections
    ADD COLUMN IF NOT EXISTS booking_list_message_id bigint
        CHECK (booking_list_message_id BETWEEN 1 AND 9007199254740991);

COMMIT;
