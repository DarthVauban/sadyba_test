BEGIN;

CREATE TABLE IF NOT EXISTS booking_private.booking_revision (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

INSERT INTO booking_private.booking_revision (singleton)
VALUES (true)
ON CONFLICT (singleton) DO NOTHING;

REVOKE ALL ON TABLE booking_private.booking_revision FROM PUBLIC;
ALTER TABLE booking_private.booking_revision ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION booking_private.advance_booking_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    UPDATE booking_private.booking_revision
    SET revision = revision + 1
    WHERE singleton;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Booking revision row is missing.';
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION booking_private.advance_booking_revision() FROM PUBLIC;

CREATE OR REPLACE TRIGGER requests_revision_insert_delete
AFTER INSERT OR DELETE ON booking_private.requests
FOR EACH ROW
EXECUTE FUNCTION booking_private.advance_booking_revision();

CREATE OR REPLACE TRIGGER requests_revision_update
AFTER UPDATE ON booking_private.requests
FOR EACH ROW
WHEN (
    ROW(OLD.booking_number, OLD.created_at, OLD.guest_name, OLD.guest_phone,
        OLD.check_in, OLD.check_out, OLD.status, OLD.notification_status)
    IS DISTINCT FROM
    ROW(NEW.booking_number, NEW.created_at, NEW.guest_name, NEW.guest_phone,
        NEW.check_in, NEW.check_out, NEW.status, NEW.notification_status)
)
EXECUTE FUNCTION booking_private.advance_booking_revision();

COMMIT;
