# Cloud-Based Bus Pass System

A production-ready REST API for online bus ticket booking, built with Node.js, Express, and PostgreSQL. Designed for cloud deployment with a focus on security, scalability, and reliability.

---

## Features

- **Secure authentication** — bcrypt password hashing, JWT with expiry and audience/issuer validation
- **Atomic bookings** — PostgreSQL transactions with row-level locking prevent double-booking
- **Price integrity** — price is always read from the database; the client can never manipulate it
- **Ticket lifecycle** — ACTIVE → USED transition is atomic and idempotent
- **Rate limiting** — 300 requests per 15 minutes per IP on all `/api` routes
- **Security headers** — Helmet.js applied globally
- **Graceful shutdown** — SIGTERM/SIGINT handlers drain the connection pool cleanly
- **Docker-first** — Dockerfile + Compose with PostgreSQL, health checks, and non-root user

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 24 |
| Framework | Express 5 |
| Database | PostgreSQL 16 |
| Auth | JWT (jsonwebtoken) + bcrypt |
| Validation | Zod |
| Security | Helmet, express-rate-limit |
| Container | Docker + Docker Compose |

---

## Getting Started

### Prerequisites

- Docker and Docker Compose installed
- Or: Node.js 18+ and a PostgreSQL 14+ instance

### With Docker (recommended)

```bash
# 1. Clone the repository
git clone <repo-url>
cd task3-cloud-bus-pass-system

# 2. Create your .env file
cp .env.example .env
# Edit .env and fill in your values

# 3. Start everything (PostgreSQL + API)
docker compose up -d

# 4. Check health
curl http://localhost:5002/health
```

### Without Docker

```bash
npm install
# Ensure .env is configured and PostgreSQL is running
# Run schema.sql against your database:
psql -U <user> -d <database> -f database/schema.sql
npm start
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | API port (default: 5002) |
| `DB_HOST` | Yes | PostgreSQL host |
| `DB_PORT` | No | PostgreSQL port (default: 5432) |
| `DB_NAME` | Yes | Database name |
| `DB_USER` | Yes | Database user |
| `DB_PASSWORD` | Yes | Database password |
| `DB_SSL` | No | Enable SSL (`true`/`false`) |
| `JWT_SECRET` | Yes | 64-byte hex secret for signing JWTs |

Generate a secure JWT secret:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

---

## API Reference

### Base URL

```
http://localhost:5002
```

### Endpoints

#### System

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/health` | No | Health check + DB connectivity |
| GET | `/api` | No | API info and endpoint listing |

#### Authentication

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | No | Create new account |
| POST | `/api/auth/login` | No | Login and receive JWT |

#### Trips

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/trips` | No | Search trips (`?source=&destination=&date=`) |
| GET | `/api/trips/:tripId/seats` | No | Seat availability for a trip |

#### Bookings

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/bookings` | Yes | Create a booking |
| GET | `/api/bookings` | Yes | List your bookings |
| GET | `/api/bookings/:id` | Yes | Get a single booking |
| PATCH | `/api/bookings/:id/cancel` | Yes | Cancel a booking |

#### Tickets

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/tickets/my` | Yes | List your tickets |
| GET | `/api/tickets/verify/:code` | No | Verify a ticket |
| POST | `/api/tickets/use/:code` | No | Consume a ticket |

---

## Request & Response Examples

### Register

```http
POST /api/auth/register
Content-Type: application/json

{
  "name": "Ali Khan",
  "email": "ali@example.com",
  "password": "SecurePass123"
}
```

Response `201`:
```json
{
  "success": true,
  "message": "Account created successfully.",
  "user": {
    "id": "1",
    "name": "Ali Khan",
    "email": "ali@example.com",
    "created_at": "2026-08-11T..."
  }
}
```

### Login

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "ali@example.com",
  "password": "SecurePass123"
}
```

Response `200`:
```json
{
  "success": true,
  "token": "eyJhbGci...",
  "user": { "id": "1", "name": "Ali Khan", "email": "ali@example.com" }
}
```

### Search Trips

```http
GET /api/trips?source=Lahore&destination=Islamabad&date=2026-08-18
```

### Create Booking

```http
POST /api/bookings
Authorization: Bearer <token>
Content-Type: application/json

{
  "tripId": 1,
  "seatId": 5
}
```

---

## Database Schema

```
users ──────────────┐
                    │
bus_operators       │
    └── buses ──────┤
                    │
routes              │
    └── trips ──────┤
          └── trip_seats
                    │
              bookings ──── tickets
                    │
               payments
```

---

## Security Design

| Threat | Mitigation |
|---|---|
| SQL injection | Parameterized queries everywhere |
| Password theft | bcrypt with cost factor 12 |
| Token forgery | JWT with secret, issuer, audience, expiry |
| Double booking | PostgreSQL `FOR UPDATE` row lock + unique constraint |
| Price manipulation | Price read from DB only, never from client |
| Ticket reuse | Atomic ACTIVE→USED in a locked transaction |
| Brute force | Rate limiter (300 req / 15 min) |
| XSS/header attacks | Helmet.js |
| User enumeration | Generic error messages on login |

---

## Docker Commands

```bash
docker compose up -d          # Start all services
docker compose down           # Stop all services
docker compose logs -f api    # Live API logs
docker compose ps             # Check container status
docker compose restart api    # Restart API only
```

---

## Project Structure

```
task3-cloud-bus-pass-system/
├── config/
│   └── database.js          # PostgreSQL connection pool
├── database/
│   └── schema.sql           # Schema + seed data
├── middleware/
│   └── auth.middleware.js   # JWT authentication
├── routes/
│   ├── auth.routes.js       # Register / login
│   ├── booking.routes.js    # Booking CRUD + cancel
│   ├── ticket.routes.js     # Verify / use / list tickets
│   └── trip.routes.js       # Trip search + seat availability
├── .dockerignore
├── .env.example
├── .gitignore
├── docker-compose.yml
├── Dockerfile
├── package.json
├── package-lock.json
└── server.js                # App entry point
```

---

## High-Traffic Scalability & Cloud Deployment

The system is designed for horizontal scaling to handle high concurrent traffic:

### Local / Docker Compose Scaling

```bash
# Scale API instances (requires an external load balancer or port mapping adjustment)
docker compose up -d --scale api=3
```

For production multi-instance setups, place a reverse proxy (Nginx / Traefik / cloud LB) in front of the API containers. The application is fully stateless; all state lives in PostgreSQL.

### Cloud-Native Dynamic Provisioning

- **Kubernetes**: Deploy the API Deployment with Horizontal Pod Autoscaler (HPA) based on CPU/memory or custom metrics (requests/sec). PostgreSQL can use a managed service (AWS RDS, Azure Database, Cloud SQL) or a StatefulSet.
- **Docker Swarm / ECS / Cloud Run**: Use service auto-scaling policies that add/remove replicas under load.
- **Connection pooling**: The Node.js `pg` Pool (max 20) combined with a cloud proxy (PgBouncer / RDS Proxy) prevents connection exhaustion under high concurrency.
- **Atomic bookings**: Row-level `FOR UPDATE` locks + unique partial index on active bookings guarantee no double-booking even when many replicas process requests simultaneously.

### Reliability Improvements over Traditional Sites

| Traditional Risk | Cloud Bus Pass Mitigation |
|---|---|
| Ticket loss / theft | Cryptographically unique ticket codes + verification tokens; digital only |
| Incorrect pricing | Price always sourced from DB; client cannot supply price |
| Double booking under load | Transactional seat lock + unique constraint |
| Server overload | Stateless API + horizontal scale-out + rate limiting |
| Data inconsistency | Full ACID transactions for booking + ticket lifecycle |

### Recommended Production Checklist

1. Set a strong `JWT_SECRET` (64+ random bytes).
2. Enable `DB_SSL=true` and use a managed PostgreSQL.
3. Put the API behind HTTPS (TLS termination at LB / Ingress).
4. Configure HPA or equivalent for dynamic server provisioning.
5. Monitor `/health` and set alerts on 5xx rates / DB latency.
6. Back up the PostgreSQL volume or use continuous backup (PITR).
