import { Router } from "express";
import { pool } from "../db.js";

// Mounted behind `authenticate` (req.userId is always set). Tickets are grouped
// by team and shared across all verified users; req.userId is recorded as the
// creator (created_by). All enums and references are validated server-side.
export const tasksRouter = Router();

const VALID_TYPES = ["bug", "feature", "fix"];
const VALID_STATES = [
  "new",
  "ready_for_implementation",
  "in_progress",
  "ready_for_acceptance",
  "done",
];

// SELECT that also exposes the creator's email for the ticket detail view.
const SELECT_WITH_CREATOR = `
  SELECT t.*, u.email AS created_by_email
  FROM tasks t
  LEFT JOIN users u ON u.id = t.user_id`;

function validateTaskInput(input, { partial = false } = {}) {
  const errors = [];
  const data = {};

  if (!partial || input.title !== undefined) {
    if (typeof input.title !== "string" || input.title.trim() === "") {
      errors.push("title is required and must be a non-empty string");
    } else {
      data.title = input.title.trim();
    }
  }

  if (!partial || input.body !== undefined) {
    if (typeof input.body !== "string" || input.body.trim() === "") {
      errors.push("body is required and must be non-empty");
    } else {
      data.body = input.body;
    }
  }

  if (!partial || input.type !== undefined) {
    if (!VALID_TYPES.includes(input.type)) {
      errors.push(`type must be one of: ${VALID_TYPES.join(", ")}`);
    } else {
      data.type = input.type;
    }
  }

  // State is optional on create (defaults to 'new'); validated when present.
  if (input.state !== undefined) {
    if (!VALID_STATES.includes(input.state)) {
      errors.push(`state must be one of: ${VALID_STATES.join(", ")}`);
    } else {
      data.state = input.state;
    }
  }

  if (input.team_id !== undefined) {
    if (!/^\d+$/.test(String(input.team_id))) {
      errors.push("team_id must be a positive integer");
    } else {
      data.team_id = Number(input.team_id);
    }
  }

  if (input.epic_id !== undefined) {
    if (input.epic_id === null) {
      data.epic_id = null;
    } else if (!/^\d+$/.test(String(input.epic_id))) {
      errors.push("epic_id must be a positive integer or null");
    } else {
      data.epic_id = Number(input.epic_id);
    }
  }

  return { errors, data };
}

/**
 * Enforce that a referenced epic belongs to the same team as the ticket.
 * Returns an error message string, or null when the pairing is valid.
 */
async function checkEpicTeam(epicId, teamId) {
  const { rows } = await pool.query("SELECT team_id FROM epics WHERE id = $1", [
    epicId,
  ]);
  if (rows.length === 0) return "epic_id does not reference an existing epic";
  if (String(rows[0].team_id) !== String(teamId))
    return "The selected epic belongs to a different team";
  return null;
}

// List tickets, optionally filtered by ?team_id=..., newest first.
tasksRouter.get("/", async (req, res, next) => {
  try {
    const teamId = req.query.team_id;
    if (teamId !== undefined && !/^\d+$/.test(String(teamId))) {
      return res.status(400).json({ error: "team_id must be a positive integer" });
    }
    // Most recently modified first (matches the board's in-column ordering).
    const { rows } = teamId
      ? await pool.query(
          `${SELECT_WITH_CREATOR} WHERE t.team_id = $1 ORDER BY t.updated_at DESC, t.id DESC`,
          [teamId]
        )
      : await pool.query(
          `${SELECT_WITH_CREATOR} ORDER BY t.updated_at DESC, t.id DESC`
        );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Get a single ticket (all fields + creator email).
tasksRouter.get("/:id", async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `${SELECT_WITH_CREATOR} WHERE t.id = $1`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Ticket not found" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// Create a ticket. Server sets created_by and the UTC timestamps.
tasksRouter.post("/", async (req, res, next) => {
  try {
    const { errors, data } = validateTaskInput(req.body);
    if (data.team_id === undefined) errors.push("team_id is required");
    if (errors.length) return res.status(400).json({ errors });

    if (data.epic_id != null) {
      const epicError = await checkEpicTeam(data.epic_id, data.team_id);
      if (epicError) return res.status(400).json({ error: epicError });
    }

    const { rows } = await pool.query(
      `INSERT INTO tasks (user_id, team_id, epic_id, type, state, title, body)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [
        req.userId,
        data.team_id,
        data.epic_id ?? null,
        data.type,
        data.state ?? "new",
        data.title,
        data.body,
      ]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === "23503") {
      return res.status(400).json({ error: "team_id does not reference an existing team" });
    }
    next(err);
  }
});

// Update a ticket (partial). Only fields whose value actually changes are
// written, so saving unchanged values does not advance modified_at.
tasksRouter.put("/:id", async (req, res, next) => {
  try {
    const { errors, data } = validateTaskInput(req.body, { partial: true });
    if (errors.length) return res.status(400).json({ errors });
    if (Object.keys(data).length === 0)
      return res.status(400).json({ error: "No valid fields to update" });

    const { rows: current } = await pool.query(
      "SELECT * FROM tasks WHERE id = $1",
      [req.params.id]
    );
    if (current.length === 0)
      return res.status(404).json({ error: "Ticket not found" });
    const existing = current[0];

    // Validate the resulting epic/team pairing so a ticket can never reference
    // an epic from another team — whether the epic, the team, or both change.
    const finalTeamId = data.team_id ?? existing.team_id;
    const finalEpicId = Object.prototype.hasOwnProperty.call(data, "epic_id")
      ? data.epic_id
      : existing.epic_id;
    if (finalEpicId != null) {
      const epicError = await checkEpicTeam(finalEpicId, finalTeamId);
      if (epicError) return res.status(400).json({ error: epicError });
    }

    // Keep only fields whose value truly differs from the stored row.
    const norm = (v) => (v == null ? null : String(v));
    const changed = {};
    for (const [key, value] of Object.entries(data)) {
      if (norm(value) !== norm(existing[key])) changed[key] = value;
    }

    // No real change → return the row untouched (modified_at not advanced).
    if (Object.keys(changed).length === 0) {
      const { rows } = await pool.query(
        `${SELECT_WITH_CREATOR} WHERE t.id = $1`,
        [req.params.id]
      );
      return res.json(rows[0]);
    }

    const fields = [];
    const values = [];
    let idx = 1;
    for (const [key, value] of Object.entries(changed)) {
      fields.push(`${key} = $${idx++}`);
      values.push(value);
    }
    fields.push(`updated_at = now()`);
    values.push(req.params.id);

    await pool.query(
      `UPDATE tasks SET ${fields.join(", ")} WHERE id = $${idx}`,
      values
    );

    // Record one activity row per changed field (stretch: activity history).
    for (const [key, value] of Object.entries(changed)) {
      await pool.query(
        `INSERT INTO ticket_activity (ticket_id, user_id, field, old_value, new_value)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          req.params.id,
          req.userId,
          key,
          existing[key] == null ? null : String(existing[key]),
          value == null ? null : String(value),
        ]
      );
    }

    const { rows } = await pool.query(
      `${SELECT_WITH_CREATOR} WHERE t.id = $1`,
      [req.params.id]
    );
    res.json(rows[0]);
  } catch (err) {
    if (err.code === "23503") {
      return res.status(400).json({ error: "team_id does not reference an existing team" });
    }
    next(err);
  }
});

// --- Comments (immutable, chronological) -------------------------------------

// List a ticket's comments, oldest first.
tasksRouter.get("/:id/comments", async (req, res, next) => {
  try {
    const { rows: ticket } = await pool.query(
      "SELECT id FROM tasks WHERE id = $1",
      [req.params.id]
    );
    if (ticket.length === 0)
      return res.status(404).json({ error: "Ticket not found" });

    const { rows } = await pool.query(
      `SELECT c.id, c.ticket_id, c.user_id, c.body, c.created_at, c.updated_at,
              u.email AS author_email
       FROM comments c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.ticket_id = $1
       ORDER BY c.created_at ASC, c.id ASC`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Add a comment. Author is the authenticated user; the ticket's modified
// timestamp is intentionally NOT touched.
tasksRouter.post("/:id/comments", async (req, res, next) => {
  try {
    const body = req.body.body;
    if (typeof body !== "string" || body.trim() === "") {
      return res
        .status(400)
        .json({ error: "Comment body is required and must be non-empty" });
    }

    const { rows: ticket } = await pool.query(
      "SELECT id FROM tasks WHERE id = $1",
      [req.params.id]
    );
    if (ticket.length === 0)
      return res.status(404).json({ error: "Ticket not found" });

    const { rows } = await pool.query(
      `INSERT INTO comments (ticket_id, user_id, body)
       VALUES ($1, $2, $3) RETURNING *`,
      [req.params.id, req.userId, body]
    );
    res.status(201).json({ ...rows[0], author_email: req.userEmail });
  } catch (err) {
    next(err);
  }
});

// Edit own comment (stretch). Only the author may edit.
tasksRouter.put("/:id/comments/:commentId", async (req, res, next) => {
  try {
    const body = req.body.body;
    if (typeof body !== "string" || body.trim() === "") {
      return res
        .status(400)
        .json({ error: "Comment body is required and must be non-empty" });
    }
    const { rows } = await pool.query(
      "SELECT * FROM comments WHERE id = $1 AND ticket_id = $2",
      [req.params.commentId, req.params.id]
    );
    const comment = rows[0];
    if (!comment) return res.status(404).json({ error: "Comment not found" });
    if (String(comment.user_id) !== String(req.userId))
      return res.status(403).json({ error: "You can only edit your own comments" });

    const updated = await pool.query(
      "UPDATE comments SET body = $1, updated_at = now() WHERE id = $2 RETURNING *",
      [body, comment.id]
    );
    res.json({ ...updated.rows[0], author_email: req.userEmail });
  } catch (err) {
    next(err);
  }
});

// Delete own comment (stretch). Only the author may delete.
tasksRouter.delete("/:id/comments/:commentId", async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM comments WHERE id = $1 AND ticket_id = $2",
      [req.params.commentId, req.params.id]
    );
    const comment = rows[0];
    if (!comment) return res.status(404).json({ error: "Comment not found" });
    if (String(comment.user_id) !== String(req.userId))
      return res.status(403).json({ error: "You can only delete your own comments" });

    await pool.query("DELETE FROM comments WHERE id = $1", [comment.id]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// Ticket activity history (stretch), newest first.
tasksRouter.get("/:id/activity", async (req, res, next) => {
  try {
    const { rows: ticket } = await pool.query(
      "SELECT id FROM tasks WHERE id = $1",
      [req.params.id]
    );
    if (ticket.length === 0)
      return res.status(404).json({ error: "Ticket not found" });

    const { rows } = await pool.query(
      `SELECT a.id, a.field, a.old_value, a.new_value, a.created_at,
              u.email AS actor_email
       FROM ticket_activity a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE a.ticket_id = $1
       ORDER BY a.created_at DESC, a.id DESC`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Delete a ticket (its comments cascade in the database).
tasksRouter.delete("/:id", async (req, res, next) => {
  try {
    const { rowCount } = await pool.query("DELETE FROM tasks WHERE id = $1", [
      req.params.id,
    ]);
    if (rowCount === 0) return res.status(404).json({ error: "Ticket not found" });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
