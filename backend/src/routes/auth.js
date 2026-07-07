import { Router } from "express";
import { pool } from "../db.js";
import {
  normalizeEmail,
  hashPassword,
  verifyPassword,
  signToken,
  generateVerificationToken,
} from "../auth.js";
import { sendVerificationEmail, sendPasswordResetEmail } from "../mailer.js";
import { authenticate } from "../middleware/authenticate.js";

export const authRouter = Router();

const TOKEN_TTL_HOURS = Number(process.env.TOKEN_TTL_HOURS || 24);
const RESET_TTL_HOURS = Number(process.env.PASSWORD_RESET_TTL_HOURS || 1);
const APP_BASE_URL = process.env.APP_BASE_URL || "http://localhost:8080";

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Issue a fresh verification token for a user and email the link.
 * Issuing a new token invalidates all earlier *unused* tokens for that user.
 */
async function issueVerification(userId, email) {
  await pool.query(
    "DELETE FROM email_verification_tokens WHERE user_id = $1 AND used_at IS NULL",
    [userId]
  );
  const token = generateVerificationToken();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_HOURS * 60 * 60 * 1000);
  await pool.query(
    `INSERT INTO email_verification_tokens (user_id, token, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, token, expiresAt]
  );
  const link = `${APP_BASE_URL}/verify?token=${token}`;
  // Fire-and-forget: delivery must not block or fail the request.
  sendVerificationEmail(email, link);
}

// POST /api/auth/signup — create an unverified account and send verification.
authRouter.post("/signup", async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password ?? "";

    const errors = [];
    if (!isValidEmail(email)) errors.push("A valid email address is required");
    if (typeof password !== "string" || password.length < 8)
      errors.push("Password must be at least 8 characters");
    if (errors.length) return res.status(400).json({ errors });

    const { rows: existing } = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [email]
    );
    if (existing.length) {
      return res
        .status(409)
        .json({ error: "An account with this email already exists" });
    }

    const passwordHash = await hashPassword(password);
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash) VALUES ($1, $2)
       RETURNING id, email`,
      [email, passwordHash]
    );
    await issueVerification(rows[0].id, email);

    res.status(201).json({
      message:
        "Account created. Check your email to verify your account before logging in.",
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login — issue a JWT for verified users only.
authRouter.post("/login", async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password ?? "";

    const { rows } = await pool.query("SELECT * FROM users WHERE email = $1", [
      email,
    ]);
    const user = rows[0];
    if (!user || !(await verifyPassword(user.password_hash, password))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    if (!user.is_verified) {
      return res.status(403).json({
        error: "Please verify your email address before logging in.",
        code: "EMAIL_NOT_VERIFIED",
      });
    }

    const token = signToken(user);
    res.json({ token, user: { id: user.id, email: user.email } });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout — stateless JWT: the client discards the token.
authRouter.post("/logout", (_req, res) => res.status(204).end());

// POST /api/auth/verify — consume a single-use token and verify the account.
authRouter.post("/verify", async (req, res, next) => {
  const client = await pool.connect();
  try {
    const token = req.body.token || req.query.token;
    if (!token)
      return res.status(400).json({ error: "Verification token is required" });

    const { rows } = await client.query(
      "SELECT * FROM email_verification_tokens WHERE token = $1",
      [token]
    );
    const record = rows[0];
    if (!record)
      return res
        .status(400)
        .json({ error: "Invalid verification link", code: "INVALID" });
    if (record.used_at)
      return res.status(400).json({
        error: "This verification link has already been used.",
        code: "USED",
      });
    if (new Date(record.expires_at).getTime() < Date.now())
      return res.status(400).json({
        error: "This verification link has expired. Request a new one.",
        code: "EXPIRED",
      });

    // Atomically consume the token and verify the user. The conditional
    // UPDATE guarantees single-use even under concurrent requests.
    await client.query("BEGIN");
    const consumed = await client.query(
      `UPDATE email_verification_tokens SET used_at = now()
       WHERE id = $1 AND used_at IS NULL RETURNING id`,
      [record.id]
    );
    if (consumed.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "This verification link has already been used.",
        code: "USED",
      });
    }
    await client.query(
      "UPDATE users SET is_verified = TRUE, updated_at = now() WHERE id = $1",
      [record.user_id]
    );
    // Invalidate any other outstanding tokens for this user.
    await client.query(
      "DELETE FROM email_verification_tokens WHERE user_id = $1 AND used_at IS NULL",
      [record.user_id]
    );
    await client.query("COMMIT");

    res.json({ message: "Email verified. You can now log in." });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    next(err);
  } finally {
    client.release();
  }
});

// POST /api/auth/resend — re-issue verification for an unverified account.
// Responds generically to avoid leaking which emails are registered.
authRouter.post("/resend", async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!isValidEmail(email))
      return res.status(400).json({ error: "A valid email address is required" });

    const { rows } = await pool.query(
      "SELECT id, is_verified FROM users WHERE email = $1",
      [email]
    );
    const user = rows[0];
    if (user && !user.is_verified) {
      await issueVerification(user.id, email);
    }

    res.json({
      message:
        "If an unverified account exists for this email, a new verification email has been sent.",
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/forgot-password — issue a reset token and email the link.
// Responds generically to avoid leaking which emails are registered.
authRouter.post("/forgot-password", async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!isValidEmail(email))
      return res.status(400).json({ error: "A valid email address is required" });

    const { rows } = await pool.query("SELECT id FROM users WHERE email = $1", [
      email,
    ]);
    const user = rows[0];
    if (user) {
      // A new token invalidates earlier unused ones.
      await pool.query(
        "DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL",
        [user.id]
      );
      const token = generateVerificationToken();
      const expiresAt = new Date(Date.now() + RESET_TTL_HOURS * 60 * 60 * 1000);
      await pool.query(
        `INSERT INTO password_reset_tokens (user_id, token, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, token, expiresAt]
      );
      sendPasswordResetEmail(email, `${APP_BASE_URL}/reset?token=${token}`);
    }

    res.json({
      message:
        "If an account exists for this email, a password reset link has been sent.",
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/reset-password — consume a single-use token and set a new password.
authRouter.post("/reset-password", async (req, res, next) => {
  const client = await pool.connect();
  try {
    const token = req.body.token;
    const password = req.body.password ?? "";
    if (!token)
      return res.status(400).json({ error: "Reset token is required" });
    if (typeof password !== "string" || password.length < 8)
      return res.status(400).json({ error: "Password must be at least 8 characters" });

    const { rows } = await client.query(
      "SELECT * FROM password_reset_tokens WHERE token = $1",
      [token]
    );
    const record = rows[0];
    if (!record)
      return res.status(400).json({ error: "Invalid reset link", code: "INVALID" });
    if (record.used_at)
      return res
        .status(400)
        .json({ error: "This reset link has already been used.", code: "USED" });
    if (new Date(record.expires_at).getTime() < Date.now())
      return res
        .status(400)
        .json({ error: "This reset link has expired. Request a new one.", code: "EXPIRED" });

    const passwordHash = await hashPassword(password);
    await client.query("BEGIN");
    const consumed = await client.query(
      `UPDATE password_reset_tokens SET used_at = now()
       WHERE id = $1 AND used_at IS NULL RETURNING id`,
      [record.id]
    );
    if (consumed.rowCount === 0) {
      await client.query("ROLLBACK");
      return res
        .status(400)
        .json({ error: "This reset link has already been used.", code: "USED" });
    }
    await client.query(
      "UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2",
      [passwordHash, record.user_id]
    );
    await client.query(
      "DELETE FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL",
      [record.user_id]
    );
    await client.query("COMMIT");

    res.json({ message: "Password updated. You can now log in." });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    next(err);
  } finally {
    client.release();
  }
});

// GET /api/auth/me — current authenticated user.
authRouter.get("/me", authenticate, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, email, is_verified, created_at FROM users WHERE id = $1",
      [req.userId]
    );
    if (!rows.length)
      return res.status(401).json({ error: "Account not found" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});
