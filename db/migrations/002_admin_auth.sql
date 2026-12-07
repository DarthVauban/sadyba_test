BEGIN;

CREATE TABLE IF NOT EXISTS booking_private.admin_sessions (
    session_hash text PRIMARY KEY,
    expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS booking_private.admin_login_limits (
    source_hash text PRIMARY KEY,
    attempts integer NOT NULL CHECK (attempts > 0),
    expires_at timestamptz NOT NULL
);

REVOKE ALL ON TABLE booking_private.admin_sessions, booking_private.admin_login_limits FROM PUBLIC;
ALTER TABLE booking_private.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_private.admin_login_limits ENABLE ROW LEVEL SECURITY;

COMMIT;
