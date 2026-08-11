"use strict";

const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { z } = require("zod");

const pool = require("../config/database");

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET;

// --------------------------------------------------
// Validation schemas
// --------------------------------------------------

const registerSchema = z.object({
  name: z
    .string({ required_error: "Name is required." })
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(100, "Name must be at most 100 characters."),

  email: z
    .string({ required_error: "Email is required." })
    .trim()
    .email("Invalid email address.")
    .max(255, "Email is too long."),

  password: z
    .string({ required_error: "Password is required." })
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be at most 128 characters."),
});

const loginSchema = z.object({
  email: z
    .string({ required_error: "Email is required." })
    .trim()
    .email("Invalid email address.")
    .max(255),

  password: z
    .string({ required_error: "Password is required." })
    .min(1, "Password is required.")
    .max(128),
});

// --------------------------------------------------
// POST /api/auth/register
// --------------------------------------------------

router.post("/register", async (req, res) => {
  try {
    const validation = registerSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid registration data.",
        errors: validation.error.issues.map((i) => i.message),
      });
    }

    const { name, email, password } = validation.data;
    const normalizedEmail = email.toLowerCase();

    // Check for existing account
    const existing = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1",
      [normalizedEmail]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Insert user
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [name.trim(), normalizedEmail, passwordHash]
    );

    return res.status(201).json({
      success: true,
      message: "Account created successfully.",
      user: result.rows[0],
    });
  } catch (error) {
    console.error("Registration error:", error.message);

    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Registration failed. Please try again.",
    });
  }
});

// --------------------------------------------------
// POST /api/auth/login
// --------------------------------------------------

router.post("/login", async (req, res) => {
  try {
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid login data.",
        errors: validation.error.issues.map((i) => i.message),
      });
    }

    if (!JWT_SECRET) {
      console.error("Login failed: JWT_SECRET is not configured.");
      return res.status(500).json({
        success: false,
        message: "Authentication service misconfigured.",
      });
    }

    const { email, password } = validation.data;
    const normalizedEmail = email.toLowerCase();

    // Find user
    const result = await pool.query(
      `SELECT id, name, email, password_hash
       FROM users
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [normalizedEmail]
    );

    // Generic message prevents user enumeration
    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const user = result.rows[0];

    if (!user.password_hash || typeof user.password_hash !== "string") {
      console.error("User has invalid password hash:", user.id);
      return res.status(500).json({
        success: false,
        message: "Authentication failed.",
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    // Sign JWT
    const token = jwt.sign(
      { sub: String(user.id), email: user.email },
      JWT_SECRET,
      {
        expiresIn: "8h",
        issuer: "task3-cloud-bus-pass-system",
        audience: "task3-api",
      }
    );

    return res.status(200).json({
      success: true,
      message: "Login successful.",
      token,
      user: {
        id: String(user.id),
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Login failed. Please try again.",
    });
  }
});

module.exports = router;
