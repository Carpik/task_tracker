import pg from "pg";

const { Pool } = pg;

// Single shared connection pool for the whole application tier.
export const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    "postgres://tasktracker:tasktracker@db:5432/tasktracker",
});

/**
 * Wait for the database to accept connections. The api container may start
 * before Postgres is fully ready, so we retry with a short backoff.
 */
export async function waitForDatabase(retries = 30, delayMs = 2000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (err) {
      console.log(
        `Database not ready (attempt ${attempt}/${retries}): ${err.message}`
      );
      if (attempt === retries) throw err;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

/**
 * Idempotent schema creation. Running this on every startup keeps the
 * persistence tier self-contained and independent of container start order.
 */
export async function initSchema() {
  // Users. Email is stored normalized (trimmed + lower-cased) so uniqueness
  // and lookups are naturally case-insensitive.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            BIGSERIAL PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_verified   BOOLEAN NOT NULL DEFAULT FALSE,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // Single-use, time-limited email verification tokens.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id         BIGSERIAL PRIMARY KEY,
      user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token      TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at    TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS evt_user_idx ON email_verification_tokens(user_id);`
  );

  // Single-use, time-limited password reset tokens.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id         BIGSERIAL PRIMARY KEY,
      user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token      TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at    TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS prt_user_idx ON password_reset_tokens(user_id);`
  );

  // Teams. Names are unique case-insensitively via an index on lower(name);
  // the trimmed display value is preserved in `name`.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS teams (
      id         BIGSERIAL PRIMARY KEY,
      name       TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS teams_name_lower_uidx ON teams (lower(name));`
  );

  // Epics belong to exactly one team (fixed at creation). ON DELETE RESTRICT
  // ties into the team delete-guard: a team with epics cannot be removed.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS epics (
      id          BIGSERIAL PRIMARY KEY,
      team_id     BIGINT NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
      title       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS epics_team_idx ON epics(team_id);`);

  // Tickets — grouped by team, shared across all verified users.
  //   type:  bug | feature | fix  (classification only)
  //   state: fixed 5-step workflow
  //   body:  required long text (Markdown/plain)
  //   user_id: created_by (set from the authenticated user)
  // team_id/epic_id use ON DELETE RESTRICT so a referenced team/epic cannot be
  // cascade-deleted (the API also guards these with clear messages).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id          SERIAL PRIMARY KEY,
      user_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
      team_id     BIGINT NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
      epic_id     BIGINT REFERENCES epics(id) ON DELETE RESTRICT,
      type        TEXT NOT NULL DEFAULT 'feature'
                    CHECK (type IN ('bug', 'feature', 'fix')),
      state       TEXT NOT NULL DEFAULT 'new'
                    CHECK (state IN ('new', 'ready_for_implementation',
                                     'in_progress', 'ready_for_acceptance', 'done')),
      title       TEXT NOT NULL,
      body        TEXT NOT NULL DEFAULT '',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Upgrade paths for databases created before teams / epics existed.
  await pool.query(
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS team_id BIGINT REFERENCES teams(id) ON DELETE RESTRICT;`
  );
  await pool.query(
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS epic_id BIGINT REFERENCES epics(id) ON DELETE RESTRICT;`
  );
  await migrateTasksSchema();
  await pool.query(`CREATE INDEX IF NOT EXISTS tasks_team_idx ON tasks(team_id);`);
  await pool.query(`CREATE INDEX IF NOT EXISTS tasks_epic_idx ON tasks(epic_id);`);

  // Comments belong to a ticket and are removed with it (cascade). Comment CRUD
  // is a separate feature; the table exists so ticket deletion honors the
  // "deleting a ticket also deletes its comments" guarantee.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS comments (
      id         BIGSERIAL PRIMARY KEY,
      ticket_id  INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
      body       TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ
    );
  `);
  // updated_at is set when a comment is edited (stretch feature).
  await pool.query(`ALTER TABLE comments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;`);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS comments_ticket_idx ON comments(ticket_id);`
  );

  // Ticket activity history (stretch): one row per field/state change.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ticket_activity (
      id         BIGSERIAL PRIMARY KEY,
      ticket_id  INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
      field      TEXT NOT NULL,
      old_value  TEXT,
      new_value  TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS ticket_activity_ticket_idx ON ticket_activity(ticket_id);`
  );

  // No seed/sample data: a freshly initialized database contains no application
  // users, teams, epics, tickets, or comments. QA creates data via the UI/API.
}

/** Whether a column exists on a table (used for idempotent migrations). */
async function columnExists(table, column) {
  const { rows } = await pool.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_name = $1 AND column_name = $2`,
    [table, column]
  );
  return rows.length > 0;
}

/**
 * Migrate legacy ticket columns to the current schema. Idempotent and a no-op
 * on freshly created databases (which already have the new columns):
 *   description -> body ; add type ; status(todo/in_progress/done) -> state.
 */
async function migrateTasksSchema() {
  if (
    (await columnExists("tasks", "description")) &&
    !(await columnExists("tasks", "body"))
  ) {
    await pool.query(`ALTER TABLE tasks RENAME COLUMN description TO body`);
  }

  if (!(await columnExists("tasks", "type"))) {
    await pool.query(
      `ALTER TABLE tasks ADD COLUMN type TEXT NOT NULL DEFAULT 'feature'`
    );
  }

  if (await columnExists("tasks", "status")) {
    if (!(await columnExists("tasks", "state"))) {
      await pool.query(`ALTER TABLE tasks ADD COLUMN state TEXT`);
    }
    await pool.query(`
      UPDATE tasks SET state = CASE status
        WHEN 'todo'        THEN 'new'
        WHEN 'in_progress' THEN 'in_progress'
        WHEN 'done'        THEN 'done'
        ELSE 'new'
      END
      WHERE state IS NULL
    `);
    await pool.query(`ALTER TABLE tasks ALTER COLUMN state SET DEFAULT 'new'`);
    await pool.query(`ALTER TABLE tasks ALTER COLUMN state SET NOT NULL`);
    await pool.query(`ALTER TABLE tasks DROP COLUMN status`);
  }
}
