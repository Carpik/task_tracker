import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

// End-to-end API business flow, exercised against the running API from inside
// the api container: signup -> verify (single-use) -> login -> create team ->
// create ticket, plus 401/403/409 guards. The test reads the verification
// token from the database and cleans up everything it creates.

const BASE = `http://127.0.0.1:${process.env.PORT || 3000}/api`;
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const email = `test_${Date.now()}@example.com`;
const password = "password123";

const json = (body, headers = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

test("signup → verify → login → team → ticket flow", async (t) => {
  let teamId;
  let ticketId;
  try {
    // Sign up (unverified).
    let r = await fetch(`${BASE}/auth/signup`, json({ email, password }));
    assert.equal(r.status, 201, "signup succeeds");

    // Login before verifying is rejected.
    r = await fetch(`${BASE}/auth/login`, json({ email, password }));
    assert.equal(r.status, 403, "login blocked until verified");

    // Read the verification token straight from the DB.
    const { rows } = await pool.query(
      `SELECT t.token FROM email_verification_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE u.email = $1 ORDER BY t.id DESC LIMIT 1`,
      [email]
    );
    assert.ok(rows.length, "a verification token was issued");
    const token = rows[0].token;

    // Verify, then confirm the token is single-use.
    r = await fetch(`${BASE}/auth/verify`, json({ token }));
    assert.equal(r.status, 200, "verification succeeds");
    r = await fetch(`${BASE}/auth/verify`, json({ token }));
    assert.equal(r.status, 400, "token is single-use");

    // Log in for real.
    r = await fetch(`${BASE}/auth/login`, json({ email, password }));
    assert.equal(r.status, 200, "login succeeds after verification");
    const { token: jwt } = await r.json();
    const auth = { authorization: `Bearer ${jwt}` };

    // Protected endpoint requires a token.
    r = await fetch(`${BASE}/tasks`);
    assert.equal(r.status, 401, "tasks require auth");

    // Create a team.
    r = await fetch(`${BASE}/teams`, json({ name: `Flow ${Date.now()}` }, auth));
    assert.equal(r.status, 201, "team created");
    teamId = (await r.json()).id;

    // Create a ticket in the team.
    r = await fetch(
      `${BASE}/tasks`,
      json(
        { title: "Flow ticket", body: "created by test", type: "bug", team_id: Number(teamId) },
        auth
      )
    );
    assert.equal(r.status, 201, "ticket created");
    ticketId = (await r.json()).id;

    // Deleting a team with tickets is a conflict.
    r = await fetch(`${BASE}/teams/${teamId}`, { method: "DELETE", headers: auth });
    assert.equal(r.status, 409, "cannot delete team with tickets");

    // The ticket is listed for its team.
    r = await fetch(`${BASE}/tasks?team_id=${teamId}`, { headers: auth });
    assert.equal(r.status, 200);
    const list = await r.json();
    assert.ok(list.some((x) => x.id === ticketId), "ticket appears in the team list");
  } finally {
    // Clean up so the database returns to its prior state.
    if (ticketId) await pool.query("DELETE FROM tasks WHERE id = $1", [ticketId]);
    if (teamId) await pool.query("DELETE FROM teams WHERE id = $1", [teamId]);
    await pool.query("DELETE FROM users WHERE email = $1", [email]);
    await pool.end();
  }
});
