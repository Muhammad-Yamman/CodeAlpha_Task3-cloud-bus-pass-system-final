"use strict";

const express = require("express");
const pool = require("../config/database");
const authenticateToken = require("../middleware/auth.middleware");

const router = express.Router();

// --------------------------------------------------
// Shared query: full ticket join
// --------------------------------------------------

const TICKET_JOIN_QUERY = `
  SELECT
    tk.id          AS ticket_id,
    tk.ticket_code,
    tk.status      AS ticket_status,
    tk.issued_at,
    tk.used_at,

    b.id           AS booking_id,
    b.booking_reference,
    b.total_price,
    b.status       AS booking_status,
    b.user_id,

    tr.id          AS trip_id,
    tr.travel_date,
    tr.departure_time,
    tr.arrival_time,
    tr.base_price,
    tr.status      AS trip_status,

    bu.id          AS bus_id,
    bu.bus_number,
    bu.total_seats,

    r.id           AS route_id,
    r.source,
    r.destination,

    ts.id          AS seat_id,
    ts.seat_number,
    ts.status      AS seat_status

  FROM tickets tk
  INNER JOIN bookings   b  ON b.id      = tk.booking_id
  INNER JOIN trips      tr ON tr.id     = b.trip_id
  INNER JOIN buses      bu ON bu.id     = tr.bus_id
  INNER JOIN routes     r  ON r.id      = tr.route_id
  INNER JOIN trip_seats ts ON ts.id     = b.seat_id
                          AND ts.trip_id = tr.id
`;

// --------------------------------------------------
// GET /api/tickets/my
// List all tickets for the authenticated user
// --------------------------------------------------

router.get("/my", authenticateToken, async (req, res) => {
  try {
    const userId = Number(req.user.sub);

    const result = await pool.query(
      `${TICKET_JOIN_QUERY}
       WHERE b.user_id = $1
       ORDER BY tk.issued_at DESC`,
      [userId]
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      tickets: result.rows.map(formatTicketResponse),
    });
  } catch (error) {
    console.error("List tickets error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve tickets.",
    });
  }
});

// --------------------------------------------------
// GET /api/tickets/verify/:ticketCode
// Public ticket verification endpoint
// --------------------------------------------------

router.get("/verify/:ticketCode", async (req, res) => {
  try {
    const ticketCode = sanitizeTicketCode(req.params.ticketCode);

    if (!ticketCode) {
      return res.status(400).json({
        success: false,
        message: "Invalid ticket code.",
      });
    }

    const result = await pool.query(
      `${TICKET_JOIN_QUERY} WHERE tk.ticket_code = $1 LIMIT 1`,
      [ticketCode]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Ticket not found.",
      });
    }

    const ticket = result.rows[0];

    // Integrity checks
    const statusCheck = checkTicketIntegrity(ticket);
    if (!statusCheck.valid) {
      return res.status(409).json({
        success: false,
        message: statusCheck.message,
        ticket: { ticketCode: ticket.ticket_code, status: ticket.ticket_status },
      });
    }

    return res.status(200).json({
      success: true,
      message: "Ticket is valid.",
      ...formatTicketResponse(ticket),
    });
  } catch (error) {
    console.error("Ticket verification error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Ticket verification failed.",
    });
  }
});

// --------------------------------------------------
// POST /api/tickets/use/:ticketCode
// Consume a ticket exactly once (atomic, row-locked)
// --------------------------------------------------

router.post("/use/:ticketCode", async (req, res) => {
  const client = await pool.connect();

  try {
    const ticketCode = sanitizeTicketCode(req.params.ticketCode);

    if (!ticketCode) {
      return res.status(400).json({
        success: false,
        message: "Invalid ticket code.",
      });
    }

    await client.query("BEGIN");

    // Lock ticket row to prevent concurrent consumption
    const result = await client.query(
      `${TICKET_JOIN_QUERY}
       WHERE tk.ticket_code = $1
       FOR UPDATE OF tk
       LIMIT 1`,
      [ticketCode]
    );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Ticket not found.",
      });
    }

    const ticket = result.rows[0];

    const statusCheck = checkTicketIntegrity(ticket);
    if (!statusCheck.valid) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: statusCheck.message,
        ticket: {
          ticketCode: ticket.ticket_code,
          status: ticket.ticket_status,
          usedAt: ticket.used_at,
        },
      });
    }

    // Mark ACTIVE → USED atomically
    const updateResult = await client.query(
      `UPDATE tickets
       SET status = 'USED', used_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND status = 'ACTIVE'
       RETURNING id, ticket_code, status, issued_at, used_at`,
      [ticket.ticket_id]
    );

    if (updateResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: "Ticket could not be consumed. Please try again.",
      });
    }

    const usedTicket = updateResult.rows[0];
    await client.query("COMMIT");

    return res.status(200).json({
      success: true,
      message: "Ticket used successfully. Have a safe journey!",
      ticket: {
        id: usedTicket.id,
        ticketCode: usedTicket.ticket_code,
        status: usedTicket.status,
        issuedAt: usedTicket.issued_at,
        usedAt: usedTicket.used_at,
      },
      trip: {
        id: ticket.trip_id,
        travelDate: ticket.travel_date,
        departureTime: ticket.departure_time,
        arrivalTime: ticket.arrival_time,
        source: ticket.source,
        destination: ticket.destination,
        busNumber: ticket.bus_number,
        seatNumber: ticket.seat_number,
      },
    });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    console.error("Ticket use error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Ticket usage failed.",
    });
  } finally {
    client.release();
  }
});

// --------------------------------------------------
// Helpers
// --------------------------------------------------

function sanitizeTicketCode(raw) {
  const code = String(raw || "").trim().toUpperCase();
  if (!code || code.length > 50) return null;
  return code;
}

function checkTicketIntegrity(ticket) {
  if (ticket.ticket_status !== "ACTIVE") {
    return {
      valid: false,
      message:
        ticket.ticket_status === "USED"
          ? "This ticket has already been used."
          : "Ticket is not active.",
    };
  }

  if (ticket.booking_status !== "CONFIRMED") {
    return { valid: false, message: "Associated booking is not confirmed." };
  }

  if (ticket.seat_status !== "BOOKED") {
    return { valid: false, message: "Associated seat is not valid." };
  }

  // Price integrity — booking price must match official trip price
  const bookingPrice = Number(ticket.total_price);
  const tripPrice = Number(ticket.base_price);

  if (
    !Number.isFinite(bookingPrice) ||
    !Number.isFinite(tripPrice) ||
    bookingPrice !== tripPrice
  ) {
    console.error("Price integrity check failed:", {
      ticketCode: ticket.ticket_code,
      bookingPrice,
      tripPrice,
    });
    return { valid: false, message: "Ticket pricing integrity check failed." };
  }

  return { valid: true };
}

function formatTicketResponse(t) {
  return {
    ticket: {
      id: t.ticket_id,
      ticketCode: t.ticket_code,
      status: t.ticket_status,
      issuedAt: t.issued_at,
      usedAt: t.used_at,
    },
    booking: {
      id: t.booking_id,
      bookingReference: t.booking_reference,
      totalPrice: t.total_price,
      status: t.booking_status,
    },
    trip: {
      id: t.trip_id,
      travelDate: t.travel_date,
      departureTime: t.departure_time,
      arrivalTime: t.arrival_time,
      status: t.trip_status,
    },
    route: {
      id: t.route_id,
      source: t.source,
      destination: t.destination,
    },
    bus: {
      id: t.bus_id,
      busNumber: t.bus_number,
      totalSeats: t.total_seats,
    },
    seat: {
      id: t.seat_id,
      seatNumber: t.seat_number,
      status: t.seat_status,
    },
  };
}

module.exports = router;
