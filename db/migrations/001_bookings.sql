BEGIN;

CREATE SCHEMA booking_private;
REVOKE ALL ON SCHEMA booking_private FROM PUBLIC;

CREATE TABLE booking_private.requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id uuid NOT NULL UNIQUE,
    guest_name text NOT NULL CHECK (char_length(guest_name) BETWEEN 1 AND 120),
    guest_phone text NOT NULL CHECK (guest_phone ~ '^[+]?[0-9]{7,15}$'),
    check_in date NOT NULL,
    check_out date NOT NULL,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'confirmed', 'rejected', 'cancelled')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    notification_status text NOT NULL DEFAULT 'pending'
        CHECK (notification_status IN ('pending', 'sent', 'failed')),
    notification_sent_at timestamptz,
    CONSTRAINT requests_positive_stay CHECK (check_out > check_in),
    CONSTRAINT requests_confirmed_periods_do_not_overlap
        EXCLUDE USING gist (daterange(check_in, check_out, '[)') WITH &&)
        WHERE (status = 'confirmed')
);

REVOKE ALL ON TABLE booking_private.requests FROM PUBLIC;
ALTER TABLE booking_private.requests ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION booking_private.create_request(
    input_request_id uuid,
    input_name text,
    input_phone text,
    input_check_in date,
    input_check_out date
)
RETURNS TABLE (id uuid, outcome text)
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog
AS $$
DECLARE
    existing_id uuid;
    same_request boolean;
BEGIN
    -- A retry waits for the transaction with the same request key to finish.
    PERFORM pg_advisory_xact_lock(hashtextextended(input_request_id::text, 0));

    SELECT request.id,
           request.guest_name = input_name AND request.guest_phone = input_phone
               AND request.check_in = input_check_in AND request.check_out = input_check_out
    INTO existing_id, same_request
    FROM booking_private.requests AS request
    WHERE request.request_id = input_request_id;

    IF FOUND THEN
        IF same_request THEN
            id := existing_id;
            outcome := 'existing';
        ELSE
            outcome := 'idempotency_conflict';
        END IF;
    ELSIF input_check_in < (clock_timestamp() AT TIME ZONE 'Europe/Kyiv')::date THEN
        outcome := 'past';
    ELSIF EXISTS (
        SELECT 1
        FROM booking_private.requests
        WHERE status = 'confirmed'
          AND daterange(check_in, check_out, '[)') && daterange(input_check_in, input_check_out, '[)')
    ) THEN
        outcome := 'unavailable';
    ELSE
        INSERT INTO booking_private.requests AS request (request_id, guest_name, guest_phone, check_in, check_out)
        VALUES (input_request_id, input_name, input_phone, input_check_in, input_check_out)
        RETURNING request.id INTO id;
        outcome := 'created';
    END IF;

    RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION booking_private.create_request(uuid, text, text, date, date) FROM PUBLIC;

CREATE FUNCTION booking_private.set_request_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION booking_private.set_request_updated_at() FROM PUBLIC;

CREATE TRIGGER requests_updated_at
BEFORE UPDATE ON booking_private.requests
FOR EACH ROW
EXECUTE FUNCTION booking_private.set_request_updated_at();

COMMIT;
