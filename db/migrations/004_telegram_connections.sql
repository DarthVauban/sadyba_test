BEGIN;

CREATE TABLE IF NOT EXISTS booking_private.telegram_connections (
    slot text PRIMARY KEY CHECK (slot IN ('active', 'pending')),
    bot_username text NOT NULL,
    encrypted_token text NOT NULL,
    chat_id bigint,
    pairing_code text,
    expires_at timestamptz,
    CONSTRAINT valid_telegram_connection CHECK (
        (slot = 'pending' AND chat_id IS NULL AND pairing_code IS NOT NULL AND expires_at IS NOT NULL)
        OR (slot = 'active' AND chat_id IS NOT NULL AND chat_id > 0 AND pairing_code IS NULL AND expires_at IS NULL)
    )
);

REVOKE ALL ON TABLE booking_private.telegram_connections FROM PUBLIC;
ALTER TABLE booking_private.telegram_connections ENABLE ROW LEVEL SECURITY;

COMMIT;
