-- ============================================================
-- TASK 3: CLOUD-BASED BUS PASS SYSTEM
-- PostgreSQL Database Schema
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. USERS
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
    id            BIGSERIAL PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    email         VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT         NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(LOWER(email));

-- ============================================================
-- 2. BUS OPERATORS
-- ============================================================

CREATE TABLE IF NOT EXISTS bus_operators (
    id            BIGSERIAL PRIMARY KEY,
    name          VARCHAR(150) NOT NULL,
    contact_email VARCHAR(255),
    contact_phone VARCHAR(30),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 3. BUSES
-- ============================================================

CREATE TABLE IF NOT EXISTS buses (
    id          BIGSERIAL PRIMARY KEY,
    operator_id BIGINT       NOT NULL,
    bus_number  VARCHAR(50)  NOT NULL UNIQUE,
    total_seats INTEGER      NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_bus_operator
        FOREIGN KEY (operator_id) REFERENCES bus_operators(id) ON DELETE RESTRICT,
    CONSTRAINT valid_total_seats CHECK (total_seats > 0)
);

CREATE INDEX IF NOT EXISTS idx_buses_operator ON buses(operator_id);

-- ============================================================
-- 4. ROUTES
-- ============================================================

CREATE TABLE IF NOT EXISTS routes (
    id          BIGSERIAL PRIMARY KEY,
    source      VARCHAR(100) NOT NULL,
    destination VARCHAR(100) NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT different_route_locations
        CHECK (LOWER(source) <> LOWER(destination))
);

CREATE INDEX IF NOT EXISTS idx_routes_src_dst ON routes(LOWER(source), LOWER(destination));

-- ============================================================
-- 5. TRIPS
-- ============================================================

CREATE TABLE IF NOT EXISTS trips (
    id             BIGSERIAL PRIMARY KEY,
    bus_id         BIGINT         NOT NULL,
    route_id       BIGINT         NOT NULL,
    travel_date    DATE           NOT NULL,
    departure_time TIME           NOT NULL,
    arrival_time   TIME           NOT NULL,
    base_price     NUMERIC(12,2)  NOT NULL,
    status         VARCHAR(20)    NOT NULL DEFAULT 'SCHEDULED',
    created_at     TIMESTAMPTZ    NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_trip_bus   FOREIGN KEY (bus_id)   REFERENCES buses(id)   ON DELETE RESTRICT,
    CONSTRAINT fk_trip_route FOREIGN KEY (route_id) REFERENCES routes(id)  ON DELETE RESTRICT,
    CONSTRAINT valid_trip_price  CHECK (base_price >= 0),
    CONSTRAINT valid_trip_status CHECK (status IN ('SCHEDULED','BOARDING','DEPARTED','COMPLETED','CANCELLED')),
    CONSTRAINT valid_trip_times  CHECK (arrival_time > departure_time)
);

CREATE INDEX IF NOT EXISTS idx_trips_search ON trips(route_id, travel_date, status);
CREATE INDEX IF NOT EXISTS idx_trips_bus    ON trips(bus_id);

-- ============================================================
-- 6. TRIP SEATS
-- ============================================================

CREATE TABLE IF NOT EXISTS trip_seats (
    id          BIGSERIAL PRIMARY KEY,
    trip_id     BIGINT      NOT NULL,
    seat_number VARCHAR(10) NOT NULL,
    status      VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_trip_seat_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    CONSTRAINT unique_trip_seat  UNIQUE (trip_id, seat_number),
    CONSTRAINT valid_seat_status CHECK (status IN ('AVAILABLE','HELD','BOOKED','BLOCKED'))
);

CREATE INDEX IF NOT EXISTS idx_trip_seats_trip_status ON trip_seats(trip_id, status);

-- ============================================================
-- 7. BOOKINGS
-- ============================================================

CREATE TABLE IF NOT EXISTS bookings (
    id                UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           BIGINT        NOT NULL,
    trip_id           BIGINT        NOT NULL,
    seat_id           BIGINT        NOT NULL,
    booking_reference VARCHAR(30)   NOT NULL UNIQUE,
    total_price       NUMERIC(12,2) NOT NULL,
    status            VARCHAR(20)   NOT NULL DEFAULT 'CONFIRMED',
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_booking_user FOREIGN KEY (user_id) REFERENCES users(id)       ON DELETE RESTRICT,
    CONSTRAINT fk_booking_trip FOREIGN KEY (trip_id) REFERENCES trips(id)        ON DELETE RESTRICT,
    CONSTRAINT fk_booking_seat FOREIGN KEY (seat_id) REFERENCES trip_seats(id)   ON DELETE RESTRICT,
    CONSTRAINT valid_booking_price  CHECK (total_price >= 0),
    CONSTRAINT valid_booking_status CHECK (status IN ('PENDING','CONFIRMED','CANCELLED','EXPIRED','COMPLETED'))
);

CREATE INDEX IF NOT EXISTS idx_bookings_user      ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_trip      ON bookings(trip_id);
CREATE INDEX IF NOT EXISTS idx_bookings_reference ON bookings(booking_reference);

-- Prevent double-booking the same seat on the same trip
CREATE UNIQUE INDEX IF NOT EXISTS unique_active_trip_seat_booking
ON bookings(trip_id, seat_id)
WHERE status IN ('PENDING', 'CONFIRMED');

-- ============================================================
-- 8. TICKETS
-- ============================================================

CREATE TABLE IF NOT EXISTS tickets (
    id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id         UUID        NOT NULL UNIQUE,
    ticket_code        VARCHAR(50) NOT NULL UNIQUE,
    verification_token TEXT        NOT NULL UNIQUE,
    status             VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    issued_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    used_at            TIMESTAMPTZ,

    CONSTRAINT fk_ticket_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE RESTRICT,
    CONSTRAINT valid_ticket_status CHECK (status IN ('ACTIVE','USED','CANCELLED','EXPIRED'))
);

CREATE INDEX IF NOT EXISTS idx_tickets_code         ON tickets(ticket_code);
CREATE INDEX IF NOT EXISTS idx_tickets_verification ON tickets(verification_token);

-- ============================================================
-- 9. PAYMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS payments (
    id                    UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id            UUID          NOT NULL,
    amount                NUMERIC(12,2) NOT NULL,
    currency              VARCHAR(3)    NOT NULL DEFAULT 'PKR',
    status                VARCHAR(20)   NOT NULL DEFAULT 'PENDING',
    transaction_reference VARCHAR(100)  UNIQUE,
    created_at            TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            TIMESTAMPTZ   NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_payment_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE RESTRICT,
    CONSTRAINT valid_payment_amount CHECK (amount >= 0),
    CONSTRAINT valid_payment_status CHECK (status IN ('PENDING','PAID','FAILED','REFUNDED'))
);

-- ============================================================
-- 10. UPDATED_AT TRIGGERS
-- ============================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at    ON users;
DROP TRIGGER IF EXISTS trg_bookings_updated_at ON bookings;
DROP TRIGGER IF EXISTS trg_payments_updated_at ON payments;

CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_bookings_updated_at
BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_payments_updated_at
BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- 11. SEED DATA (for testing — safe to run multiple times)
-- ============================================================

INSERT INTO bus_operators (name, contact_email, contact_phone)
SELECT 'Daewoo Express', 'info@daewoo.com.pk', '+92-42-111-007-008'
WHERE NOT EXISTS (SELECT 1 FROM bus_operators WHERE name = 'Daewoo Express');

INSERT INTO bus_operators (name, contact_email, contact_phone)
SELECT 'Faisal Movers', 'support@faisalmovers.com', '+92-300-1234567'
WHERE NOT EXISTS (SELECT 1 FROM bus_operators WHERE name = 'Faisal Movers');

INSERT INTO buses (operator_id, bus_number, total_seats)
SELECT o.id, 'DW-001', 40
FROM bus_operators o WHERE o.name = 'Daewoo Express'
  AND NOT EXISTS (SELECT 1 FROM buses WHERE bus_number = 'DW-001');

INSERT INTO buses (operator_id, bus_number, total_seats)
SELECT o.id, 'FM-002', 45
FROM bus_operators o WHERE o.name = 'Faisal Movers'
  AND NOT EXISTS (SELECT 1 FROM buses WHERE bus_number = 'FM-002');

INSERT INTO routes (source, destination)
SELECT 'Lahore', 'Islamabad'
WHERE NOT EXISTS (SELECT 1 FROM routes WHERE LOWER(source)='lahore' AND LOWER(destination)='islamabad');

INSERT INTO routes (source, destination)
SELECT 'Karachi', 'Hyderabad'
WHERE NOT EXISTS (SELECT 1 FROM routes WHERE LOWER(source)='karachi' AND LOWER(destination)='hyderabad');

-- Sample trips (7 days from now)
INSERT INTO trips (bus_id, route_id, travel_date, departure_time, arrival_time, base_price, status)
SELECT b.id, r.id,
       CURRENT_DATE + INTERVAL '7 days',
       '08:00', '12:00', 1200.00, 'SCHEDULED'
FROM buses b, routes r
WHERE b.bus_number = 'DW-001'
  AND r.source = 'Lahore' AND r.destination = 'Islamabad'
  AND NOT EXISTS (
    SELECT 1 FROM trips t2
    WHERE t2.bus_id = b.id AND t2.route_id = r.id
      AND t2.travel_date = CURRENT_DATE + INTERVAL '7 days'
  );

INSERT INTO trips (bus_id, route_id, travel_date, departure_time, arrival_time, base_price, status)
SELECT b.id, r.id,
       CURRENT_DATE + INTERVAL '7 days',
       '09:00', '11:30', 800.00, 'SCHEDULED'
FROM buses b, routes r
WHERE b.bus_number = 'FM-002'
  AND r.source = 'Karachi' AND r.destination = 'Hyderabad'
  AND NOT EXISTS (
    SELECT 1 FROM trips t2
    WHERE t2.bus_id = b.id AND t2.route_id = r.id
      AND t2.travel_date = CURRENT_DATE + INTERVAL '7 days'
  );

-- Generate seats for all trips that have no seats yet
DO $$
DECLARE
  t_row trips%ROWTYPE;
  b_row buses%ROWTYPE;
  seat_count INT;
  i INT;
BEGIN
  FOR t_row IN SELECT * FROM trips LOOP
    SELECT COUNT(*) INTO seat_count FROM trip_seats WHERE trip_id = t_row.id;
    IF seat_count = 0 THEN
      SELECT * INTO b_row FROM buses WHERE id = t_row.bus_id;
      FOR i IN 1..b_row.total_seats LOOP
        INSERT INTO trip_seats (trip_id, seat_number, status)
        VALUES (t_row.id, LPAD(i::TEXT, 2, '0'), 'AVAILABLE');
      END LOOP;
    END IF;
  END LOOP;
END;
$$;
