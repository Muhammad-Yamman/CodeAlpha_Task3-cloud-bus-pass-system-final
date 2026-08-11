"use strict";

const express = require("express");
const crypto = require("crypto");

const pool = require("../config/database");
const authenticateToken = require("../middleware/auth.middleware");

const router = express.Router();

// --------------------------------------------------
// POST /api/bookings
// Create a secure, atomic bus booking
// --------------------------------------------------

router.post("/", authenticateToken, async (req, res) => {
  const client = await pool.connect();
  let txStarted = false;

  try {
    const { tripId, seatId } = req.body;

    const parsedTripId = Number(tripId);
    const parsedSeatId = Number(seatId);

    if (
      !Number.isInteger(parsedTripId) || parsedTripId <= 0 ||
      !Number.isInteger(parsedSeatId) || parsedSeatId <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid tripId and seatId are required.",
      });
    }

    await client.query("BEGIN");
    txStarted = true;

    // Lock the seat row to prevent concurrent double-booking
    const seatResult = await client.query(
      `SELECT
         ts.id, ts.trip_id, ts.seat_number, ts.status,
         t.base_price, t.status AS trip_status, t.travel_date
       FROM trip_seats AS ts
       INNER JOIN trips AS t ON t.id = ts.trip_id
       WHERE ts.id = $1 AND ts.trip_id = $2
       FOR UPDATE`,
      [parsedSeatId, parsedTripId]
    );

    if (seatResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Seat not found for this trip.",
      });
    }

    const seat = seatResult.rows[0];

    if (seat.trip_status !== "SCHEDULED") {
      await client.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: "This trip is not available for booking.",
      });
    }

    if (seat.status !== "AVAILABLE") {
      await client.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: "This seat is no longer available.",
      });
    }

    // Price is always taken from the database — never from the client
    const officialPrice = Number(seat.base_price);

    if (!Number.isFinite(officialPrice) || officialPrice < 0) {
      await client.query("ROLLBACK");
      return res.status(500).json({
        success: false,
        message: "Invalid trip pricing configuration.",
      });
    }

    const userId = Number(req.user.sub);

    if (!Number.isInteger(userId) || userId <= 0) {
      await client.query("ROLLBACK");
      return res.status(401).json({
        success: false,
        message: "Invalid authenticated user.",
      });
    }

    // Unique booking reference
    const bookingReference = `BUS-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;

    // Insert booking
    const bookingResult = await client.query(
      `INSERT INTO bookings (user_id, trip_id, seat_id, booking_reference, total_price, status)
       VALUES ($1, $2, $3, $4, $5, 'CONFIRMED')
       RETURNING id, user_id, trip_id, seat_id, booking_reference, total_price, status, created_at, updated_at`,
      [userId, parsedTripId, parsedSeatId, bookingReference, officialPrice]
    );

    const booking = bookingResult.rows[0];

    // Mark seat as booked (double-check with WHERE status = 'AVAILABLE')
    const seatUpdate = await client.query(
      `UPDATE trip_seats
       SET status = 'BOOKED'
       WHERE id = $1 AND trip_id = $2 AND status = 'AVAILABLE'`,
      [parsedSeatId, parsedTripId]
    );

    if (seatUpdate.rowCount !== 1) {
      throw new Error("Seat could not be marked as booked — race condition detected.");
    }

    // Generate cryptographically secure ticket code and verification token
    const ticketCode = `TKT-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
    const verificationToken = crypto.randomBytes(32).toString("hex");

    const ticketResult = await client.query(
      `INSERT INTO tickets (booking_id, ticket_code, verification_token, status)
       VALUES ($1, $2, $3, 'ACTIVE')
       RETURNING id, ticket_code, status, issued_at`,
      [booking.id, ticketCode, verificationToken]
    );

    const ticket = ticketResult.rows[0];

    await client.query("COMMIT");
    txStarted = false;

    return res.status(201).json({
      success: true,
      message: "Booking confirmed successfully.",
      booking: {
        id: booking.id,
        bookingReference: booking.booking_reference,
        tripId: booking.trip_id,
        seatId: booking.seat_id,
        totalPrice: booking.total_price,
        status: booking.status,
        createdAt: booking.created_at,
      },
      ticket: {
        id: ticket.id,
        ticketCode: ticket.ticket_code,
        status: ticket.status,
        issuedAt: ticket.issued_at,
      },
    });
  } catch (error) {
    if (txStarted) {
      try { await client.query("ROLLBACK"); } catch (_) {}
    }

    console.error("BOOKING ERROR:", error.message, "| code:", error.code);

    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "This seat has already been booked.",
      });
    }

    if (error.code === "23503") {
      return res.status(400).json({
        success: false,
        message: "Invalid user, trip, or seat reference.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Booking failed. Please try again.",
    });
  } finally {
    client.release();
  }
});

// --------------------------------------------------
// GET /api/bookings
// List all bookings for the authenticated user
// --------------------------------------------------

router.get("/", authenticateToken, async (req, res) => {
  try {
    const userId = Number(req.user.sub);

    const result = await pool.query(
      `SELECT
         b.id, b.booking_reference, b.total_price, b.status,
         b.created_at, b.updated_at,
         t.travel_date, t.departure_time, t.arrival_time,
         r.source, r.destination,
         bu.bus_number,
         ts.seat_number,
         tk.ticket_code, tk.status AS ticket_status
       FROM bookings b
       INNER JOIN trips t         ON t.id  = b.trip_id
       INNER JOIN routes r        ON r.id  = t.route_id
       INNER JOIN buses bu        ON bu.id = t.bus_id
       INNER JOIN trip_seats ts   ON ts.id = b.seat_id
       LEFT  JOIN tickets tk      ON tk.booking_id = b.id
       WHERE b.user_id = $1
       ORDER BY b.created_at DESC`,
      [userId]
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      bookings: result.rows,
    });
  } catch (error) {
    console.error("List bookings error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve bookings.",
    });
  }
});

// --------------------------------------------------
// GET /api/bookings/:id
// Get a single booking by ID (owner only)
// --------------------------------------------------

router.get("/:id", authenticateToken, async (req, res) => {
  try {
    const userId = Number(req.user.sub);
    const bookingId = req.params.id;

    const result = await pool.query(
      `SELECT
         b.id, b.booking_reference, b.total_price, b.status,
         b.created_at, b.updated_at,
         t.travel_date, t.departure_time, t.arrival_time,
         r.source, r.destination,
         bu.bus_number,
         ts.seat_number,
         tk.ticket_code, tk.status AS ticket_status, tk.issued_at
       FROM bookings b
       INNER JOIN trips t         ON t.id  = b.trip_id
       INNER JOIN routes r        ON r.id  = t.route_id
       INNER JOIN buses bu        ON bu.id = t.bus_id
       INNER JOIN trip_seats ts   ON ts.id = b.seat_id
       LEFT  JOIN tickets tk      ON tk.booking_id = b.id
       WHERE b.id = $1 AND b.user_id = $2
       LIMIT 1`,
      [bookingId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    return res.status(200).json({
      success: true,
      booking: result.rows[0],
    });
  } catch (error) {
    console.error("Get booking error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve booking.",
    });
  }
});

// --------------------------------------------------
// PATCH /api/bookings/:id/cancel
// Cancel a booking (owner only, before travel date)
// --------------------------------------------------

router.patch("/:id/cancel", authenticateToken, async (req, res) => {
  const client = await pool.connect();
  let txStarted = false;

  try {
    const userId = Number(req.user.sub);
    const bookingId = req.params.id;

    await client.query("BEGIN");
    txStarted = true;

    // Lock the booking row
    const bookingResult = await client.query(
      `SELECT b.id, b.status, b.seat_id, b.trip_id, t.travel_date
       FROM bookings b
       INNER JOIN trips t ON t.id = b.trip_id
       WHERE b.id = $1 AND b.user_id = $2
       FOR UPDATE`,
      [bookingId, userId]
    );

    if (bookingResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    const booking = bookingResult.rows[0];

    if (booking.status === "CANCELLED") {
      await client.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: "Booking is already cancelled.",
      });
    }

    if (booking.status === "COMPLETED") {
      await client.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: "Completed bookings cannot be cancelled.",
      });
    }

    // Prevent cancellation on or after the travel date
    const travelDate = new Date(booking.travel_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    travelDate.setHours(0, 0, 0, 0);

    if (travelDate <= today) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: "Bookings cannot be cancelled on or after the travel date.",
      });
    }

    // Cancel booking
    await client.query(
      "UPDATE bookings SET status = 'CANCELLED' WHERE id = $1",
      [bookingId]
    );

    // Release the seat
    await client.query(
      "UPDATE trip_seats SET status = 'AVAILABLE' WHERE id = $1",
      [booking.seat_id]
    );

    // Cancel the ticket
    await client.query(
      "UPDATE tickets SET status = 'CANCELLED' WHERE booking_id = $1",
      [bookingId]
    );

    await client.query("COMMIT");
    txStarted = false;

    return res.status(200).json({
      success: true,
      message: "Booking cancelled successfully.",
    });
  } catch (error) {
    if (txStarted) {
      try { await client.query("ROLLBACK"); } catch (_) {}
    }
    console.error("Cancel booking error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to cancel booking.",
    });
  } finally {
    client.release();
  }
});

module.exports = router;
