BEGIN;

ALTER TABLE booking_private.telegram_connections
    DROP CONSTRAINT IF EXISTS valid_telegram_connection;

ALTER TABLE booking_private.telegram_connections
    ADD CONSTRAINT valid_telegram_connection CHECK (
        (slot = 'pending' AND chat_id IS NULL AND pairing_code IS NOT NULL AND expires_at IS NOT NULL)
        OR (slot = 'active' AND (chat_id IS NULL OR chat_id > 0) AND pairing_code IS NULL AND expires_at IS NULL)
    );

CREATE TABLE IF NOT EXISTS booking_private.telegram_subscribers (
    bot_id bigint NOT NULL CHECK (bot_id > 0),
    chat_id bigint NOT NULL CHECK (chat_id > 0),
    subscribed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    unsubscribed_at timestamptz,
    booking_list_message_id bigint CHECK (booking_list_message_id BETWEEN 1 AND 9007199254740991),
    PRIMARY KEY (bot_id, chat_id)
);

CREATE TABLE IF NOT EXISTS booking_private.telegram_booking_deliveries (
    booking_id uuid NOT NULL REFERENCES booking_private.requests(id) ON DELETE CASCADE,
    bot_id bigint NOT NULL CHECK (bot_id > 0),
    chat_id bigint NOT NULL CHECK (chat_id > 0),
    delivered_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (booking_id, bot_id, chat_id)
);

REVOKE ALL ON TABLE booking_private.telegram_subscribers, booking_private.telegram_booking_deliveries FROM PUBLIC;
ALTER TABLE booking_private.telegram_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_private.telegram_booking_deliveries ENABLE ROW LEVEL SECURITY;

COMMIT;
