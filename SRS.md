# Software Requirements Specification

## Cloud-Based Bus Pass System

**Version:** 1.0.0
**Date:** August 2026
**Status:** Final

---

## Table of Contents

1. Introduction
2. Overall Description
3. System Architecture
4. Functional Requirements
5. Non-Functional Requirements
6. Database Design
7. API Specification
8. Security Requirements
9. Deployment Requirements
10. Constraints and Assumptions

---

## 1. Introduction

### 1.1 Purpose

This document specifies the software requirements for the Cloud-Based Bus Pass System (CBPS), an online ticket booking platform designed to replace traditional paper-based bus pass systems. The system provides secure, scalable, and reliable bus ticket booking through a REST API hosted on cloud infrastructure.

### 1.2 Scope

The CBPS covers user registration, authentication, trip search, seat booking, digital ticket issuance, and ticket verification. It is designed to handle high concurrent traffic through cloud-native architecture, while preventing ticket loss, theft, and pricing inconsistencies that affect traditional systems.

### 1.3 Definitions

| Term | Definition |
|---|---|
| Booking | A confirmed reservation of a specific seat on a specific trip |
| Ticket | A digital pass issued upon booking confirmation, used to board a bus |
| Trip | A scheduled bus journey on a specific date between two locations |
| Seat | A specific numbered seat on a trip's bus |
| JWT | JSON Web Token — a signed, stateless authentication credential |
| UUID | Universally Unique Identifier — used for booking and ticket IDs |

### 1.4 References

- OWASP REST API Security Guidelines
- PostgreSQL 16 Documentation
- Node.js 24 LTS Documentation
- Express 5 Documentation

---

## 2. Overall Description

### 2.1 Product Perspective

The CBPS replaces manual bus pass offices and paper tickets with a cloud-hosted API. Users access the system via web or mobile clients that communicate with the API over HTTPS. All state is persisted in a PostgreSQL database with full transactional integrity.

### 2.2 Product Functions

- User account management (registration, login)
- Trip discovery with filtering by source, destination, and date
- Real-time seat availability checking
- Atomic seat booking with digital ticket generation
- Ticket verification by bus conductors
- Booking cancellation with automatic seat release

### 2.3 User Classes

| User Class | Description |
|---|---|
| Passenger | Registers, searches trips, books seats, manages bookings |
| Bus Conductor | Verifies and consumes tickets at boarding |
| System Administrator | Manages routes, buses, operators, and trip schedules (via database) |

### 2.4 Operating Environment

- Cloud-hosted Linux containers (Docker)
- PostgreSQL 16 database
- Node.js 24 runtime
- REST API consumed by any HTTP client

### 2.5 Design Constraints

- All booking operations must be atomic
- Prices must never be taken from client input
- Every ticket code must be globally unique
- The system must remain functional under concurrent load without data corruption

---

## 3. System Architecture

### 3.1 High-Level Architecture

```
Client (Postman / Web / Mobile)
        │ HTTPS
        ▼
  [ API Server — Express 5 ]
        │
  [ Middleware Layer ]
  ├── Helmet (security headers)
  ├── Rate Limiter (300 req / 15 min)
  ├── Body Parser (10 KB limit)
  └── JWT Authentication
        │
  [ Route Handlers ]
  ├── /api/auth      — registration, login
  ├── /api/trips     — search, seat availability
  ├── /api/bookings  — create, list, cancel
  └── /api/tickets   — verify, use, list
        │
  [ PostgreSQL 16 ]
  ├── Connection Pool (max 20)
  ├── Transactions (ACID)
  └── Row-level locking (FOR UPDATE)
```

### 3.2 Scalability Design

The API is stateless (authentication via JWT) which allows horizontal scaling by adding container replicas behind a load balancer. The database uses a connection pool and indexes on all frequently-queried columns. Queries are parameterized to prevent injection and enable query plan caching.

### 3.3 Reliability Design

- PostgreSQL transactions ensure atomicity on all booking operations
- Row-level locking (`SELECT ... FOR UPDATE`) prevents race conditions
- Unique database constraints serve as a final safety net against double-booking
- Graceful shutdown drains in-flight requests before closing the database pool
- Docker health checks restart unhealthy containers automatically

---

## 4. Functional Requirements

### 4.1 Authentication

**FR-AUTH-01 — Register**
The system shall allow a new user to register with a name, email, and password. The email must be unique. The password must be at least 8 characters. The password is stored as a bcrypt hash (cost factor 12) and never in plaintext.

**FR-AUTH-02 — Login**
The system shall authenticate a user by email and password. On success, it shall return a signed JWT valid for 8 hours. On failure, it shall return a generic error that does not reveal whether the email exists.

**FR-AUTH-03 — Token Validation**
Protected endpoints shall reject requests with missing, expired, or tampered tokens with HTTP 401.

### 4.2 Trips

**FR-TRIP-01 — Search Trips**
The system shall return all SCHEDULED trips. Results may be filtered by source city, destination city, and travel date. Results include available seat count.

**FR-TRIP-02 — Seat Availability**
The system shall return the status (AVAILABLE, BOOKED, HELD, BLOCKED) of every seat for a given trip.

### 4.3 Bookings

**FR-BOOK-01 — Create Booking**
An authenticated user shall be able to book an available seat on a scheduled trip. The total price is taken from `trips.base_price` in the database; client-supplied prices are ignored. The operation is atomic: it locks the seat, creates the booking, marks the seat as BOOKED, generates a ticket, and commits — all in a single transaction.

**FR-BOOK-02 — Prevent Double Booking**
The system shall guarantee that a seat cannot be booked more than once simultaneously, even under concurrent requests. This is enforced by `SELECT ... FOR UPDATE` and a partial unique index on `bookings(trip_id, seat_id)` where status is PENDING or CONFIRMED.

**FR-BOOK-03 — List Bookings**
An authenticated user shall be able to retrieve all their bookings with associated trip and ticket details.

**FR-BOOK-04 — Cancel Booking**
An authenticated user shall be able to cancel a CONFIRMED booking. Cancellation atomically sets the booking to CANCELLED, sets the ticket to CANCELLED, and releases the seat back to AVAILABLE.

### 4.4 Tickets

**FR-TKT-01 — Ticket Generation**
A unique, cryptographically random ticket code (format: `TKT-<16 hex chars>`) is generated automatically when a booking is confirmed.

**FR-TKT-02 — Ticket Verification**
Any caller (no authentication required) shall be able to verify a ticket by its code. The response confirms the ticket is ACTIVE, the booking is CONFIRMED, the seat is BOOKED, and the price matches the official trip price.

**FR-TKT-03 — Ticket Consumption**
A ticket can be consumed exactly once. The ACTIVE → USED transition is performed inside a locked transaction. Concurrent attempts to use the same ticket result in only one success; the rest receive HTTP 409.

**FR-TKT-04 — List My Tickets**
An authenticated user shall be able to retrieve all their tickets with full trip and route details.

---

## 5. Non-Functional Requirements

### 5.1 Performance

- API response time under normal load: < 300 ms (p95)
- Database connection pool: 20 concurrent connections
- Rate limit: 300 requests per 15 minutes per IP address

### 5.2 Security

- All passwords hashed with bcrypt, cost factor 12
- JWTs signed with HS256, include issuer, audience, and expiry claims
- All database queries use parameterized statements (no string interpolation)
- Helmet.js sets security-related HTTP response headers
- Non-root container user in Docker
- `.env` files excluded from version control and Docker image

### 5.3 Reliability

- ACID-compliant transactions on all booking and ticket operations
- Row-level locking prevents lost updates under concurrent load
- Connection pool with idle timeout and connection timeout configured
- Automatic container restart on failure (`restart: unless-stopped`)
- Docker health check with retry policy

### 5.4 Scalability

- Stateless API (JWT) — horizontally scalable
- Database indexes on all foreign keys and filter columns
- Connection pooling with configurable pool size

### 5.5 Maintainability

- Single-responsibility route files
- Centralized database pool in `config/database.js`
- Centralized auth middleware
- All secrets via environment variables, never hardcoded

---

## 6. Database Design

### 6.1 Entity Relationship

```
bus_operators (1) ──── (N) buses
buses (1) ──── (N) trips
routes (1) ──── (N) trips
trips (1) ──── (N) trip_seats
trips (1) ──── (N) bookings
users (1) ──── (N) bookings
trip_seats (1) ──── (1) bookings (active)
bookings (1) ──── (1) tickets
bookings (1) ──── (N) payments
```

### 6.2 Key Constraints

| Constraint | Table | Purpose |
|---|---|---|
| UNIQUE(email) | users | One account per email |
| UNIQUE(trip_id, seat_number) | trip_seats | No duplicate seats |
| UNIQUE(trip_id, seat_id) WHERE status IN ('PENDING','CONFIRMED') | bookings | No double-booking |
| UNIQUE(ticket_code) | tickets | No duplicate tickets |
| CHECK(base_price >= 0) | trips | No negative prices |
| CHECK(arrival_time > departure_time) | trips | Valid trip schedule |

---

## 7. API Specification

### 7.1 Authentication

All protected endpoints require:
```
Authorization: Bearer <JWT>
```

### 7.2 HTTP Status Codes

| Code | Meaning |
|---|---|
| 200 | Success |
| 201 | Resource created |
| 400 | Invalid request data |
| 401 | Unauthenticated |
| 404 | Resource not found |
| 409 | Conflict (seat taken, ticket used, etc.) |
| 429 | Rate limit exceeded |
| 500 | Internal server error |

### 7.3 Standard Response Envelope

Success:
```json
{ "success": true, "message": "...", "data": {} }
```

Error:
```json
{ "success": false, "message": "Human-readable reason." }
```

---

## 8. Security Requirements

### 8.1 Data Protection

- Passwords never stored or logged in plaintext
- JWT secret is a minimum 32-byte random value stored in environment variables
- Sensitive fields (password_hash, verification_token) are never returned in API responses

### 8.2 Input Validation

- All inputs validated with Zod schemas before any database access
- Request body size limited to 10 KB
- Ticket codes sanitized (uppercase, length-checked) before DB queries

### 8.3 Anti-Enumeration

- Login returns the same error message whether the email exists or not
- Response timing is not artificially equalized (bcrypt naturally provides some protection)

### 8.4 Concurrency Safety

- All seat-booking paths use `SELECT ... FOR UPDATE` to serialize access
- The ACTIVE → USED ticket transition includes `WHERE status = 'ACTIVE'` in the UPDATE to prevent TOCTOU races
- Unique partial indexes serve as a database-level backstop

---

## 9. Deployment Requirements

### 9.1 Docker Deployment

```bash
docker compose up -d
```

This starts:
- PostgreSQL 16 container with schema auto-applied
- API container waiting for DB health check before starting

### 9.2 Cloud Deployment Considerations

For production cloud deployment (AWS / GCP / Azure):

- Replace the local PostgreSQL service with a managed database (RDS, Cloud SQL, Azure Database for PostgreSQL)
- Set `DB_SSL=true` and configure SSL certificates
- Run multiple API container replicas behind an Application Load Balancer
- Store secrets in a secrets manager (AWS Secrets Manager, GCP Secret Manager)
- Enable container auto-scaling based on CPU/request metrics
- Set up centralized logging (CloudWatch, Stackdriver, Azure Monitor)

### 9.3 Required Environment Variables for Production

```
PORT=5002
NODE_ENV=production
DB_HOST=<managed-db-host>
DB_PORT=5432
DB_NAME=<database-name>
DB_USER=<database-user>
DB_PASSWORD=<strong-password>
DB_SSL=true
JWT_SECRET=<64-byte-hex>
```

---

## 10. Constraints and Assumptions

### 10.1 Constraints

- The API does not implement a payment gateway; the `payments` table is reserved for future integration
- Admin operations (creating routes, buses, trips) are performed directly via the database
- The system does not send email notifications; this is planned for a future version

### 10.2 Assumptions

- All monetary values are in PKR (Pakistani Rupee)
- A passenger may hold multiple bookings on different trips simultaneously
- Bus conductors use the public verify/use ticket endpoints without authentication
- Travel dates are provided in ISO 8601 format (`YYYY-MM-DD`)
- Times are stored and returned in `HH:MM` 24-hour format
