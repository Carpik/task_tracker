import { Router } from "express";
import { pool } from "../db.js";

// Mounted behind `authenticate`. Epics belong to exactly one team, fixed at
// creation; the team reference cannot be changed later.
export const epicsRouter = Router();

function validateTitle(raw) {
  if (typeof raw !== "string") return null;
  const title = raw.trim();
  return title === "" ? null : title;
}

// List epics, optionally filtered by ?team_id=..., with referencing-ticket counts.
epicsRouter.get("/", async (req, res, next) => {
  try {
    const teamId = req.query.team_id;
    if (teamId !== undefined && !/^\d+$/.test(String(teamId))) {
      return res.status(400).json({ error: "team_id must be a positive integer" });
    }
    const base = `
      SELECT e.id, e.team_id, e.title, e.description, e.created_at, e.updated_at,
             COUNT(t.id)::int AS ticket_count
      FROM epics e
      LEFT JOIN tasks t ON t.epic_id = e.id`;
    const { rows } = teamId
      ? await pool.query(
          `${base} WHERE e.team_id = $1 GROUP BY e.id ORDER BY lower(e.title)`,
          [teamId]
        )
      : await pool.query(`${base} GROUP BY e.id ORDER BY lower(e.title)`);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Get a single epic.
epicsRouter.get("/:id", async (req, res, next) => {
  try {
    const { rows } = await pool.query("SELECT * FROM epics WHERE id = $1", [
      req.params.id,
    ]);
    if (rows.length === 0) return res.status(404).json({ error: "Epic not found" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// Create an epic in a team.
epicsRouter.post("/", async (req, res, next) => {
  try {
    const title = validateTitle(req.body.title);
    const teamId = req.body.team_id;

    const errors = [];
    if (!title) errors.push("Epic title is required");
    if (teamId === undefined || !/^\d+$/.test(String(teamId)))
      errors.push("team_id is required");
    if (errors.length) return res.status(400).json({ errors });

    const description =
      typeof req.body.description === "string" ? req.body.description : "";

    const { rows } = await pool.query(
      `INSERT INTO epics (team_id, title, description)
       VALUES ($1, $2, $3) RETURNING *`,
      [Number(teamId), title, description]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === "23503") {
      return res
        .status(400)
        .json({ error: "team_id does not reference an existing team" });
    }
    next(err);
  }
});

// Update an epic. Title/description only — the team cannot be changed.
epicsRouter.put("/:id", async (req, res, next) => {
  try {
    const { rows: current } = await pool.query(
      "SELECT * FROM epics WHERE id = $1",
      [req.params.id]
    );
    if (current.length === 0)
      return res.status(404).json({ error: "Epic not found" });

    if (
      req.body.team_id !== undefined &&
      String(req.body.team_id) !== String(current[0].team_id)
    ) {
      return res.status(400).json({ error: "An epic's team cannot be changed" });
    }

    const data = {};
    const errors = [];
    if (req.body.title !== undefined) {
      const title = validateTitle(req.body.title);
      if (!title) errors.push("Epic title is required");
      else data.title = title;
    }
    if (req.body.description !== undefined) {
      if (typeof req.body.description !== "string")
        errors.push("description must be a string");
      else data.description = req.body.description;
    }
    if (errors.length) return res.status(400).json({ errors });
    if (Object.keys(data).length === 0)
      return res.status(400).json({ error: "No valid fields to update" });

    const fields = [];
    const values = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      fields.push(`${key} = $${idx++}`);
      values.push(value);
    }
    fields.push("updated_at = now()");
    values.push(req.params.id);

    const { rows } = await pool.query(
      `UPDATE epics SET ${fields.join(", ")} WHERE id = $${idx} RETURNING *`,
      values
    );
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// Delete an epic — blocked while any ticket references it.
epicsRouter.delete("/:id", async (req, res, next) => {
  try {
    const { rows: exists } = await pool.query(
      "SELECT id FROM epics WHERE id = $1",
      [req.params.id]
    );
    if (exists.length === 0)
      return res.status(404).json({ error: "Epic not found" });

    const { rows: counts } = await pool.query(
      "SELECT COUNT(*)::int AS ticket_count FROM tasks WHERE epic_id = $1",
      [req.params.id]
    );
    const ticketCount = counts[0].ticket_count;
    if (ticketCount > 0) {
      return res.status(409).json({
        error:
          `Cannot delete this epic: ${ticketCount} ` +
          `ticket${ticketCount === 1 ? "" : "s"} still ` +
          `reference${ticketCount === 1 ? "s" : ""} it. ` +
          `Reassign or delete them first.`,
      });
    }

    await pool.query("DELETE FROM epics WHERE id = $1", [req.params.id]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
