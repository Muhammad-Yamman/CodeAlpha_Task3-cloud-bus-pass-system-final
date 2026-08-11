"use strict";

const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const pool = require("./config/database");
const authRoutes = require("./routes/auth.routes");
const tripRoutes = require("./routes/trip.routes");
const bookingRoutes = require("./routes/booking.routes");
const ticketRoutes = require("./routes/ticket.routes");

const app = express();
const PORT = Number(process.env.PORT) || 5002;

// --------------------------------------------------
// Security middleware
// --------------------------------------------------

app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);

// --------------------------------------------------
// Body parser
// --------------------------------------------------

app.use(
  express.json({
    limit: "10kb",
  })
);

// --------------------------------------------------
// Request logger
// --------------------------------------------------

app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.originalUrl}`);
  next();
});

// --------------------------------------------------
// Rate limiting
// --------------------------------------------------

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

app.use("/api", apiLimiter);

// --------------------------------------------------
// Routes
// --------------------------------------------------

app.use("/api/auth", authRoutes);
app.use("/api/trips", tripRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/tickets", ticketRoutes);

// --------------------------------------------------
// Health check
// --------------------------------------------------

app.get("/health", async (_req, res) => {
  try {
    const result = await pool.query("SELECT NOW() AS current_time");
    return res.status(200).json({
      success: true,
      message: "Cloud Bus Pass System is running.",
      database: "PostgreSQL connected",
      databaseTime: result.rows[0].current_time,
    });
  } catch (error) {
    console.error("Database health check failed:", error.message);
    return res.status(500).json({
      success: false,
      message: "Database connection failed.",
    });
  }
});

// --------------------------------------------------
// API information
// --------------------------------------------------

app.get("/api", (_req, res) => {
  return res.status(200).json({
    success: true,
    service: "Cloud-Based Bus Pass System",
    version: "1.0.0",
    endpoints: {
      health: "GET /health",
      authentication: {
        register: "POST /api/auth/register",
        login: "POST /api/auth/login",
      },
      trips: {
        search: "GET /api/trips?source=&destination=&date=",
        seats: "GET /api/trips/:tripId/seats",
      },
      bookings: {
        create: "POST /api/bookings",
        list: "GET /api/bookings",
        get: "GET /api/bookings/:id",
        cancel: "PATCH /api/bookings/:id/cancel",
      },
      tickets: {
        verify: "GET /api/tickets/verify/:ticketCode",
        use: "POST /api/tickets/use/:ticketCode",
        myTickets: "GET /api/tickets/my",
      },
    },
  });
});

// --------------------------------------------------
// 404 handler
// --------------------------------------------------

app.use((_req, res) => {
  return res.status(404).json({
    success: false,
    message: "Route not found.",
  });
});

// --------------------------------------------------
// Global error handler
// --------------------------------------------------

app.use((error, _req, res, _next) => {
  console.error("Unhandled server error:", error);
  if (res.headersSent) return;
  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
});

// --------------------------------------------------
// Start server
// --------------------------------------------------

const server = app.listen(PORT, () => {
  console.log(`Task 3 Cloud Bus Pass System running on http://localhost:${PORT}`);
});

// --------------------------------------------------
// Graceful shutdown
// --------------------------------------------------

const shutdown = async (signal) => {
  console.log(`${signal} received. Shutting down gracefully...`);
  server.close(async () => {
    try {
      await pool.end();
      console.log("Database pool closed.");
      process.exit(0);
    } catch (error) {
      console.error("Error during shutdown:", error.message);
      process.exit(1);
    }
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
