# Cloud Based Bus Pass System

A secure REST API for digital bus trip discovery, seat reservation, booking management, and ticket verification.

The system is designed to demonstrate production oriented backend engineering practices including secure authentication, transactional booking, PostgreSQL data integrity, concurrency control, containerization, and cloud deployment.

## Author

**Muhammad-Yamman**

## Project Overview

The Cloud Based Bus Pass System provides a backend API for managing the complete lifecycle of a bus journey:

```text
User Registration
       |
       v
Authentication
       |
       v
Trip Search
       |
       v
Seat Availability
       |
       v
Seat Booking
       |
       v
Digital Ticket Generation
       |
       v
Ticket Verification
       |
       v
Ticket Consumption
```

The application is implemented as a stateless REST API with PostgreSQL used for persistent application data.

## Technology Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 24 |
| Backend Framework | Express 5 |
| Database | PostgreSQL 16 |
| Authentication | JWT |
| Password Hashing | bcrypt |
| Validation | Zod |
| HTTP Security | Helmet |
| Rate Limiting | express-rate-limit |
| Database Driver | node-postgres |
| Containerization | Docker |
| Local Orchestration | Docker Compose |
| Source Control | Git and GitHub |
| Cloud Platform | Railway |
| API Testing | Postman or Thunder Client |

## Core Features

### Authentication

* User registration
* Secure password hashing with bcrypt
* JWT based authentication
* Eight hour JWT expiration
* JWT issuer and audience validation
* Protected application endpoints
* Generic authentication errors

### Trip Management

* Search scheduled trips
* Filter by source
* Filter by destination
* Filter by travel date
* Retrieve seat availability

### Booking Management

* Authenticated booking creation
* Transactional booking operations
* PostgreSQL row level locking
* Protection against concurrent double booking
* Server controlled booking prices
* Booking reference generation
* Booking retrieval
* Booking cancellation
* Automatic seat release after cancellation

### Ticket Management

* Automatic ticket generation after successful booking
* Secure ticket codes
* Ticket verification
* Ticket consumption
* Atomic ticket state transition
* Protection against ticket reuse
* Ticket and booking integrity validation

### Security

* Helmet security headers
* API rate limiting
* Zod request validation
* Parameterized PostgreSQL queries
* bcrypt password hashing
* JWT signature validation
* Cryptographically secure ticket identifiers
* Server side price validation
* Non root Docker container
* Environment based secrets
* Graceful database shutdown

## System Architecture

```text
                         Client
                  Postman or Frontend
                          |
                        HTTPS
                          |
                          v
                       Railway
                          |
                          v
                 Node.js and Express
                       REST API
                          |
          +---------------+---------------+
          |               |               |
          v               v               v
   Authentication       Trips         Bookings
          |               |               |
          +---------------+---------------+
                          |
                          v
                     PostgreSQL
                          |
                          v
                       Tickets
```

## Project Structure

```text
bus-pass-system/
|
├── config/
│   └── database.js
|
├── database/
│   └── schema.sql
|
├── middleware/
│   └── auth.middleware.js
|
├── routes/
│   ├── auth.routes.js
│   ├── trip.routes.js
│   ├── booking.routes.js
│   └── ticket.routes.js
|
├── .dockerignore
├── .env.example
├── .gitignore
├── docker-compose.yml
├── Dockerfile
├── package.json
├── package-lock.json
├── server.js
├── SRS.md
└── README.md
```

## File Responsibilities

| File or Directory | Responsibility |
|---|---|
| `config/database.js` | PostgreSQL connection pool |
| `database/schema.sql` | Database schema and seed data |
| `middleware/auth.middleware.js` | JWT authentication |
| `routes/auth.routes.js` | Registration and login |
| `routes/trip.routes.js` | Trip search and seat availability |
| `routes/booking.routes.js` | Booking operations |
| `routes/ticket.routes.js` | Ticket operations |
| `server.js` | Express application entry point |
| `Dockerfile` | Production container configuration |
| `docker-compose.yml` | Local API and PostgreSQL environment |
| `.env.example` | Environment variable template |
| `SRS.md` | Software requirements specification |
| `README.md` | Project documentation |

## Local Development

### Prerequisites

Install the following:

* Node.js 24 or later
* PostgreSQL 16 or later
* Docker Desktop
* Git

### Clone the Repository

```bash
git clone <YOUR-GITHUB-REPOSITORY-URL>
cd task3-cloud-bus-pass-system
```

If the application is located inside a subdirectory:

```bash
cd bus-pass-system
```

### Environment Configuration

Create a local environment file using the provided template.

On macOS or Linux:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure the required PostgreSQL and JWT values in `.env`.

### Install Dependencies

```bash
npm install
```

### Start the Application

```bash
npm start
```

The default local address is:

```text
http://localhost:5002
```

## Docker Development

Docker Compose is recommended when you want to run the API and PostgreSQL together.

Start the services:

```bash
docker compose up -d
```

Check running services:

```bash
docker compose ps
```

View API logs:

```bash
docker compose logs -f api
```

Stop the services:

```bash
docker compose down
```

## Health Check

The application provides a database aware health endpoint:

```http
GET /health
```

Local example:

```text
http://localhost:5002/health
```

A successful response looks similar to:

```json
{
  "success": true,
  "message": "Cloud Bus Pass System is running.",
  "database": "PostgreSQL connected",
  "databaseTime": "2026-08-12T00:00:00.000Z"
}
```

The health endpoint confirms that the API is running and that PostgreSQL is reachable.

## API Reference

The following endpoints are available.

### System Endpoints

| Method | Endpoint | Authentication | Purpose |
|---|---|---|---|
| GET | `/` | No | API status |
| GET | `/health` | No | API and database health |
| GET | `/api` | No | API information |

### Authentication

#### Register

```http
POST /api/auth/register
Content-Type: application/json
```

Example request:

```json
{
  "name": "Test User",
  "email": "testuser@example.com",
  "password": "Test@12345"
}
```

#### Login

```http
POST /api/auth/login
Content-Type: application/json
```

Example request:

```json
{
  "email": "testuser@example.com",
  "password": "Test@12345"
}
```

Successful authentication returns a JWT token.

Authenticated requests use:

```http
Authorization: Bearer <JWT>
```

### Trips

#### Search Trips

```http
GET /api/trips
```

Optional query parameters:

```text
source
destination
date
```

Example:

```http
GET /api/trips?source=Lahore&destination=Islamabad&date=2026-08-18
```

#### Seat Availability

```http
GET /api/trips/:tripId/seats
```

Example:

```http
GET /api/trips/1/seats
```

### Bookings

Booking endpoints require authentication.

#### Create Booking

```http
POST /api/bookings
Authorization: Bearer <JWT>
Content-Type: application/json
```

Example:

```json
{
  "tripId": 1,
  "seatId": 5
}
```

The server retrieves the official trip price from PostgreSQL. The client cannot override the booking price.

#### List My Bookings

```http
GET /api/bookings
Authorization: Bearer <JWT>
```

#### Get Booking

```http
GET /api/bookings/:id
Authorization: Bearer <JWT>
```

#### Cancel Booking

```http
PATCH /api/bookings/:id/cancel
Authorization: Bearer <JWT>
```

Cancellation is performed transactionally and releases the associated seat.

### Tickets

#### My Tickets

```http
GET /api/tickets/my
Authorization: Bearer <JWT>
```

#### Verify Ticket

```http
GET /api/tickets/verify/:ticketCode
```

Ticket verification checks ticket status, booking status, seat status, and price integrity.

#### Use Ticket

```http
POST /api/tickets/use/:ticketCode
```

A valid ticket transitions from:

```text
ACTIVE
  |
  v
USED
```

The state transition is protected against concurrent reuse.

## Authentication Flow

Registration:

```text
Client
  |
  v
POST /register
  |
  v
Validate input
  |
  v
Hash password with bcrypt
  |
  v
Store user in PostgreSQL
```

Login:

```text
Client
  |
  v
POST /login
  |
  v
Validate credentials
  |
  v
Verify bcrypt password
  |
  v
Generate JWT
  |
  v
Return token
```

Protected request:

```text
Client
  |
  v
Authorization: Bearer <JWT>
  |
  v
JWT middleware
  |
  v
Validate signature, issuer, audience and expiration
  |
  v
Protected endpoint
```

## Database Integrity

The booking system is designed to prevent inconsistent booking states and concurrent double booking.

A booking transaction follows this general process:

```text
BEGIN
  |
  v
Validate user
  |
  v
Validate trip
  |
  v
Lock requested seat
  |
  v
Check seat availability
  |
  v
Read official trip price
  |
  v
Create booking
  |
  v
Mark seat as booked
  |
  v
Create ticket
  |
  v
COMMIT
```

If any operation fails, the transaction is rolled back.

This approach ensures that two concurrent requests cannot successfully reserve the same seat.

## Price Integrity

The booking amount is determined by the server.

The client does not control the final booking price.

```text
Trip
  |
  v
PostgreSQL official price
  |
  v
Booking transaction
  |
  v
Booking total price
```

This prevents clients from attempting to submit manipulated prices.

## Ticket Integrity

Ticket verification performs multiple checks:

```text
Ticket exists
      |
      v
Ticket is ACTIVE
      |
      v
Booking is CONFIRMED
      |
      v
Seat is BOOKED
      |
      v
Booking price matches trip price
      |
      v
Ticket is valid
```

Ticket consumption uses an atomic state transition to prevent the same ticket from being used more than once.

## Security Model

| Security Area | Implementation |
|---|---|
| SQL injection | Parameterized PostgreSQL queries |
| Password protection | bcrypt |
| Authentication | JWT |
| Token validation | Signature, issuer, audience and expiration |
| Input validation | Zod |
| HTTP security | Helmet |
| Rate limiting | express-rate-limit |
| Ticket identifiers | Secure random generation |
| Price manipulation | Server controlled pricing |
| Container privileges | Non root Docker user |
| Secrets | Environment variables |
| Database lifecycle | Graceful shutdown |

## Rate Limiting

API requests are rate limited to:

```text
300 requests per 15 minutes per IP
```

When the limit is exceeded, the API returns:

```json
{
  "success": false,
  "message": "Too many requests. Please try again later."
}
```

For a horizontally scaled production environment, a shared rate limit store should be considered.

## Environment Variables

The application uses environment variables for configuration.

Typical variables include:

```text
PORT
NODE_ENV
DB_HOST
DB_PORT
DB_NAME
DB_USER
DB_PASSWORD
DB_SSL
JWT_SECRET
```

Never commit `.env` to GitHub.

Never place production credentials, database passwords, JWT secrets, or API keys inside the README or source code.

A strong JWT secret can be generated with:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

## Railway Deployment

The application is deployed to Railway as a cloud hosted Node.js API.

### Deployment Architecture

```text
GitHub Repository
       |
       v
Railway
       |
       v
Docker Build
       |
       v
Node.js and Express API
       |
       v
PostgreSQL
       |
       v
Public HTTPS API
```

### Deployment Process

1. Push the application to GitHub.
2. Connect the GitHub repository to Railway.
3. Configure production environment variables in Railway.
4. Railway builds the application using the Docker configuration.
5. Railway starts the Node.js server.
6. Railway provides a public HTTPS domain.
7. New commits can trigger automatic deployments when GitHub deployment integration is enabled.

### Railway Environment Variables

Configure production values in the Railway service environment:

```text
NODE_ENV=production
DB_HOST=<production-postgres-host>
DB_PORT=5432
DB_NAME=<database-name>
DB_USER=<database-user>
DB_PASSWORD=<database-password>
DB_SSL=true
JWT_SECRET=<strong-production-secret>
```

Use the actual PostgreSQL connection values provided by the production database environment.

### Railway Port Handling

The application supports Railway's dynamic port assignment:

```javascript
const PORT = Number(process.env.PORT) || 5002;
```

Railway's `PORT` value takes precedence in production.

### Public Cloud Endpoints

After Railway generates the public domain, the following endpoints are available:

```text
https://<your-railway-domain>/
https://<your-railway-domain>/health
https://<your-railway-domain>/api
```

The root endpoint confirms that the API is running.

The health endpoint verifies API availability and PostgreSQL connectivity.

The API endpoint returns the available API resources.

## Testing the Cloud Deployment

Use Postman or Thunder Client for API testing.

Recommended sequence:

```text
GET /
       |
       v
GET /health
       |
       v
GET /api
       |
       v
POST /api/auth/register
       |
       v
POST /api/auth/login
       |
       v
GET /api/trips
       |
       v
GET /api/trips/:tripId/seats
       |
       v
POST /api/bookings
       |
       v
GET /api/bookings
       |
       v
GET /api/tickets/my
       |
       v
GET /api/tickets/verify/:ticketCode
       |
       v
POST /api/tickets/use/:ticketCode
```

For POST and PATCH requests, use a REST client rather than the browser address bar.

## Docker

Build the production image:

```bash
docker build -t cloud-bus-pass-system .
```

Run the container:

```bash
docker run --env-file .env -p 5002:5002 cloud-bus-pass-system
```

Start the complete local environment:

```bash
docker compose up -d
```

Stop the environment:

```bash
docker compose down
```

## Health Monitoring

The application exposes:

```http
GET /health
```

The endpoint executes a PostgreSQL query to verify database connectivity.

This makes it suitable for deployment health checks and operational monitoring.

## Graceful Shutdown

The application handles `SIGINT` and `SIGTERM`.

During shutdown:

```text
Stop accepting requests
       |
       v
Close HTTP server
       |
       v
Close PostgreSQL pool
       |
       v
Exit process
```

This helps prevent abandoned database connections during container restarts and cloud deployments.

## HTTP Status Codes

| Status | Meaning |
|---:|---|
| 200 | Successful request |
| 201 | Resource created |
| 400 | Invalid request |
| 401 | Authentication required or invalid |
| 404 | Resource not found |
| 409 | Resource or state conflict |
| 429 | Rate limit exceeded |
| 500 | Internal server error |

## Production Considerations

For larger production deployments, the following improvements can be considered:

* Automated database migrations
* Continuous integration tests
* Structured application logging
* Centralized logging
* Distributed tracing
* Metrics and monitoring
* Automated database backups
* Database connection proxying
* Redis based distributed rate limiting
* OpenAPI documentation
* Dependency vulnerability scanning
* Automated security testing
* Load testing
* Separate staging and production environments

## Project Status

| Component | Status |
|---|---|
| REST API | Complete |
| User Registration | Complete |
| JWT Authentication | Complete |
| Trip Search | Complete |
| Seat Availability | Complete |
| Transactional Booking | Complete |
| Double Booking Protection | Complete |
| Ticket Generation | Complete |
| Ticket Verification | Complete |
| Ticket Consumption | Complete |
| Booking Cancellation | Complete |
| PostgreSQL Integration | Complete |
| Docker Support | Complete |
| Docker Compose | Complete |
| Health Check | Complete |
| Railway Deployment | Complete |
| GitHub Integration | Complete |

## Documentation

Additional project requirements are documented in:

```text
SRS.md
```

Database definitions are available in:

```text
database/schema.sql
```

## Development Principles

The project follows several backend engineering principles.

### Data Integrity

Critical operations such as booking and ticket consumption are transactional.

### Server Authority

The server is responsible for authentication state, seat state, booking state, ticket validity, and pricing.

### Secure Defaults

Input validation, parameterized database queries, password hashing, JWT validation, rate limiting, security headers, and environment based secrets are part of the application design.

### Cloud Readiness

The API is containerized, environment configurable, stateless at the application layer, connected to PostgreSQL, and deployed through GitHub and Railway.

## License

This project was developed for academic and educational purposes.

## Author

**Muhammad-Yamman**

Cloud Based Bus Pass System

Built with Node.js, Express, PostgreSQL, Docker, GitHub, and Railway.
