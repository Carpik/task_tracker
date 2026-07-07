import { hash, verify } from "@node-rs/argon2";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";

// In production JWT_SECRET must be supplied via the environment. The default
// exists only so a clean checkout boots; it is intentionally obvious.
const JWT_SECRET = process.env.JWT_SECRET || "dev-insecure-secret-change-me";
const JWT_TTL = process.env.JWT_TTL || "7d";

/**
 * Normalize an email for storage and comparison: trimmed and lower-cased so
 * addresses are unique and matched case-insensitively.
 */
export function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

// Argon2id is the default algorithm for @node-rs/argon2's hash().
export function hashPassword(plain) {
  return hash(plain);
}

export async function verifyPassword(hashString, plain) {
  try {
    return await verify(hashString, plain);
  } catch {
    return false;
  }
}

export function signToken(user) {
  return jwt.sign({ sub: String(user.id), email: user.email }, JWT_SECRET, {
    expiresIn: JWT_TTL,
  });
}

// Throws if the token is invalid or expired.
export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export function generateVerificationToken() {
  return crypto.randomBytes(32).toString("hex");
}
