import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

// Stretch features exercised against the running API from inside the container:
// password reset, comment edit/delete, and ticket activity history.

const BASE = `http://127.0.0.1:${process.env.PORT || 3000}/api`;
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const email = `stretch_${Date.now()}@example.com`;
let password = "password123";

const json = (body, headers = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

async function tokenFor(table) {
  const { rows } = await pool.query(
    `SELECT t.token FROM ${table} t JOIN users u ON u.id = t.user_id
     WHERE u.email = $1 ORDER BY t.id DESC LIMIT 1`,
    [email]
  );
  return rows[0]?.token;
}

test("password reset + comment edit/delete + activity", async () => {
  let teamId;
  let ticketId;
  try {
    // Create and verify an account.
    await fetch(`${BASE}/auth/signup`, json({ email, password }));
    await fetch(`${BASE}/auth/verify`, json({ token: await tokenFor("email_verification_tokens") }));

    // --- Password reset ---
    let r = await fetch(`${BASE}/auth/forgot-password`, json({ email }));
    assert.equal(r.status, 200);
    const resetToken = await tokenFor("password_reset_tokens");
    assert.ok(resetToken, "reset token issued");
    password = "newpassword456";
    r = await fetch(`${BASE}/auth/reset-password`, json({ token: resetToken, password }));
    assert.equal(r.status, 200, "password reset succeeds");
    // Reused reset token is rejected.
    r = await fetch(`${BASE}/auth/reset-password`, json({ token: resetToken, password }));
    assert.equal(r.status, 400, "reset token is single-use");

    // Log in with the new password.
    r = await fetch(`${BASE}/auth/login`, json({ email, password }));
    assert.equal(r.status, 200, "login with new password");
    const { token: jwt } = await r.json();
    const auth = { authorization: `Bearer ${jwt}` };

    // Set up a ticket.
    r = await fetch(`${BASE}/teams`, json({ name: `Stretch ${Date.now()}` }, auth));
    teamId = (await r.json()).id;
    r = await fetch(
      `${BASE}/tasks`,
      json({ title: "T", body: "b", type: "bug", team_id: Number(teamId) }, auth)
    );
    ticketId = (await r.json()).id;

    // --- Comment edit/delete ---
    r = await fetch(`${BASE}/tasks/${ticketId}/comments`, json({ body: "first" }, auth));
    assert.equal(r.status, 201);
    const commentId = (await r.json()).id;
    r = await fetch(
      `${BASE}/tasks/${ticketId}/comments/${commentId}`,
      { method: "PUT", headers: { "content-type": "application/json", ...auth }, body: JSON.stringify({ body: "edited" }) }
    );
    assert.equal(r.status, 200, "author can edit comment");
    assert.equal((await r.json()).body, "edited");
    r = await fetch(`${BASE}/tasks/${ticketId}/comments/${commentId}`, { method: "DELETE", headers: auth });
    assert.equal(r.status, 204, "author can delete comment");

    // --- Activity history ---
    r = await fetch(
      `${BASE}/tasks/${ticketId}`,
      { method: "PUT", headers: { "content-type": "application/json", ...auth }, body: JSON.stringify({ state: "in_progress" }) }
    );
    assert.equal(r.status, 200);
    r = await fetch(`${BASE}/tasks/${ticketId}/activity`, { headers: auth });
    assert.equal(r.status, 200);
    const acts = await r.json();
    assert.ok(
      acts.some((a) => a.field === "state" && a.new_value === "in_progress"),
      "state change recorded in activity"
    );
  } finally {
    if (ticketId) await pool.query("DELETE FROM tasks WHERE id = $1", [ticketId]);
    if (teamId) await pool.query("DELETE FROM teams WHERE id = $1", [teamId]);
    await pool.query("DELETE FROM users WHERE email = $1", [email]);
    await pool.end();
  }
});
