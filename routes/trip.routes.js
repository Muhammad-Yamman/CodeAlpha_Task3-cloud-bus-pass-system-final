"use strict";

const express = require("express");
const pool = require("../config/database");

const router = express.Router();

// --------------------------------------------------
// GET /api/trips
// Search available trips with optional filters
// --------------------------------------------------

router.get("/", async (req, res) => {
  try {
    const { source, destination, date } = req.query;

    let query = `
      SELECT
        t.id          AS trip_id,
        b.bus_number,
        bo.name       AS operator_name,
        r.source,
        r.destination,
        t.travel_date,
        t.departure_time,
        t.arrival_time,
        t.base_price,
        t.status,
        COUNT(ts.id) FILTER (WHERE ts.status = 'AVAILABLE')::int AS available_seats,
        COUNT(ts.id)::int                                          AS total_seats
      FROM trips t
      INNER JOIN buses b     ON b.id = t.bus_id
      INNER JOIN bus_operators bo ON bo.id = b.operator_id
      INNER JOIN routes r    ON r.id = t.route_id
      LEFT  JOIN trip_seats ts ON ts.trip_id = t.id
      WHERE t.status = 'SCHEDULED'
    `;

    const values = [];
    let idx = 1;

    if (source) {
      query += ` AND LOWER(r.source) = LOWER($${idx++})`;
      values.push(source.trim());
    }

    if (destination) {
      query += ` AND LOWER(r.destination) = LOWER($${idx++})`;
      values.push(destination.trim());
    }

    if (date) {
      query += ` AND t.travel_date = $${idx++}`;
      values.push(date);
    }

    query += `
      GROUP BY
        t.id, b.bus_number, bo.name,
        r.source, r.destination,
        t.travel_date, t.departure_time,
        t.arrival_time, t.base_price, t.status
      ORDER BY t.travel_date ASC, t.departure_time ASC
    `;

    const result = await pool.query(query, values);

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      trips: result.rows,
    });
  } catch (error) {
    console.error("Trip search error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to search trips.",
    });
  }
});

// --------------------------------------------------
// GET /api/trips/:tripId/seats
// Get seat availability for a specific trip
// --------------------------------------------------

router.get("/:tripId/seats", async (req, res) => {
  try {
    const tripId = Number(req.params.tripId);

    if (!Number.isInteger(tripId) || tripId <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid trip ID.",
      });
    }

    // Verify trip exists and is schedulable
    const tripCheck = await pool.query(
      "SELECT id, status FROM trips WHERE id = $1 LIMIT 1",
      [tripId]
    );

    if (tripCheck.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Trip not found.",
      });
    }

    const seats = await pool.query(
      `SELECT id, seat_number, status
       FROM trip_seats
       WHERE trip_id = $1
       ORDER BY id ASC`,
      [tripId]
    );

    if (seats.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No seats found for this trip.",
      });
    }

    const available = seats.rows.filter((s) => s.status === "AVAILABLE").length;

    return res.status(200).json({
      success: true,
      tripId,
      tripStatus: tripCheck.rows[0].status,
      totalSeats: seats.rows.length,
      availableSeats: available,
      seats: seats.rows,
    });
  } catch (error) {
    console.error("Seat availability error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve seat availability.",
    });
  }
});

module.exports = router;
