import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeEmail,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  generateVerificationToken,
} from "../src/auth.js";

// Backend business logic: email normalization, password hashing, sessions.

test("normalizeEmail trims and lower-cases", () => {
  assert.equal(normalizeEmail("  Foo@Bar.COM "), "foo@bar.com");
  assert.equal(normalizeEmail("USER@EXAMPLE.com"), "user@example.com");
});

test("passwords are hashed (Argon2id) and verified, wrong password rejected", async () => {
  const hash = await hashPassword("password123");
  assert.notEqual(hash, "password123", "hash must not equal the plaintext");
  assert.match(hash, /^\$argon2id\$/, "uses Argon2id");
  assert.equal(await verifyPassword(hash, "password123"), true);
  assert.equal(await verifyPassword(hash, "wrong-password"), false);
});

test("JWT round-trips and rejects tampering", () => {
  const token = signToken({ id: 42, email: "a@b.com" });
  const payload = verifyToken(token);
  assert.equal(payload.sub, "42");
  assert.equal(payload.email, "a@b.com");
  assert.throws(() => verifyToken(token + "tampered"));
});

test("verification tokens are unique 64-char hex", () => {
  const a = generateVerificationToken();
  const b = generateVerificationToken();
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, b);
});
