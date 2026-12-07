BEGIN;

ALTER TABLE booking_private.booking_revision
    ADD COLUMN IF NOT EXISTS availability_revision bigint NOT NULL DEFAULT 0 CHECK (availability_revision >= 0);

CREATE OR REPLACE FUNCTION booking_private.advance_booking_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
    availability_changed boolean;
    next_availability_revision bigint;
BEGIN
    IF TG_OP = 'INSERT' THEN
        availability_changed := NEW.status = 'confirmed';
    ELSIF TG_OP = 'DELETE' THEN
        availability_changed := OLD.status = 'confirmed';
    ELSE
        availability_changed := (OLD.status = 'confirmed' OR NEW.status = 'confirmed')
            AND ROW(OLD.status, OLD.check_in, OLD.check_out)
                IS DISTINCT FROM ROW(NEW.status, NEW.check_in, NEW.check_out);
    END IF;

    UPDATE booking_private.booking_revision
    SET revision = revision + 1,
        availability_revision = availability_revision + CASE WHEN availability_changed THEN 1 ELSE 0 END
    WHERE singleton
    RETURNING availability_revision INTO next_availability_revision;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Booking revision row is missing.';
    END IF;

    IF availability_changed THEN
        PERFORM pg_notify('booking_availability', next_availability_revision::text);
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION booking_private.advance_booking_revision() FROM PUBLIC;

COMMIT;
