import { Router } from "express";
import { pool } from "../db.js";

// Mounted behind `authenticate`. Teams are shared: any verified user may view
// and manage any team (ownership/membership is out of scope).
export const teamsRouter = Router();

function validateName(raw) {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  return name === "" ? null : name;
}

// List all teams with their ticket and epic counts, ordered by name.
// Subqueries (not JOINs) keep the two counts independent.
teamsRouter.get("/", async (_req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT t.id, t.name, t.created_at, t.updated_at,
             (SELECT COUNT(*) FROM tasks WHERE tasks.team_id = t.id)::int AS ticket_count,
             (SELECT COUNT(*) FROM epics WHERE epics.team_id = t.id)::int AS epic_count
      FROM teams t
      ORDER BY lower(t.name)
    `);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Create a team.
teamsRouter.post("/", async (req, res, next) => {
  try {
    const name = validateName(req.body.name);
    if (!name)
      return res.status(400).json({ error: "Team name is required" });

    const { rows } = await pool.query(
      "INSERT INTO teams (name) VALUES ($1) RETURNING *",
      [name]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res
        .status(409)
        .json({ error: "A team with this name already exists" });
    }
    next(err);
  }
});

// Rename a team.
teamsRouter.put("/:id", async (req, res, next) => {
  try {
    const name = validateName(req.body.name);
    if (!name)
      return res.status(400).json({ error: "Team name is required" });

    const { rows } = await pool.query(
      "UPDATE teams SET name = $1, updated_at = now() WHERE id = $2 RETURNING *",
      [name, req.params.id]
    );
    if (rows.length === 0)
      return res.status(404).json({ error: "Team not found" });
    res.json(rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res
        .status(409)
        .json({ error: "A team with this name already exists" });
    }
    next(err);
  }
});

// Delete a team — only when it holds no tickets (or epics). No cascade.
teamsRouter.delete("/:id", async (req, res, next) => {
  try {
    const { rows: exists } = await pool.query(
      "SELECT id FROM teams WHERE id = $1",
      [req.params.id]
    );
    if (exists.length === 0)
      return res.status(404).json({ error: "Team not found" });

    // Guard: block deletion while the team still contains tickets or epics.
    const { rows: counts } = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM tasks WHERE team_id = $1) AS ticket_count,
         (SELECT COUNT(*)::int FROM epics WHERE team_id = $1) AS epic_count`,
      [req.params.id]
    );
    const { ticket_count: ticketCount, epic_count: epicCount } = counts[0];
    if (ticketCount > 0 || epicCount > 0) {
      const parts = [];
      if (ticketCount > 0)
        parts.push(`${ticketCount} ticket${ticketCount === 1 ? "" : "s"}`);
      if (epicCount > 0)
        parts.push(`${epicCount} epic${epicCount === 1 ? "" : "s"}`);
      return res.status(409).json({
        error:
          `Cannot delete this team: it still contains ${parts.join(" and ")}. ` +
          `Move or delete them first.`,
      });
    }

    await pool.query("DELETE FROM teams WHERE id = $1", [req.params.id]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
