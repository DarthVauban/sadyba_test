BEGIN;

ALTER TABLE booking_private.telegram_connections
    ADD COLUMN IF NOT EXISTS menu_installed_at timestamptz,
    ADD COLUMN IF NOT EXISTS menu_install_attempted_at timestamptz;

COMMIT;
