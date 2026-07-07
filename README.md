# Task Tracker

A functional task tracker built in a classic **three-tier (3T) architecture**.

## Architecture

| Tier | Technology | Container | Responsibility |
|------|------------|-----------|----------------|
| **Presentation** | React SPA (Vite), served by nginx | `web` | UI rendered in the browser; also reverse-proxies `/api` to the backend |
| **Application / API** | Node.js + Express | `api` | Stateless HTTP API: authentication (Argon2id + JWT), email verification, teams, team-scoped tickets, input validation |
| **Persistence** | PostgreSQL 16 | `db` | Durable storage for all application data |

The three logical tiers are strictly separated: the SPA never talks to the database directly, and the database is not exposed outside the container network — only the application tier can reach it.

```
Browser ──▶ web (nginx :8080)
               ├─ static SPA files
               └─ /api/* ──▶ api (Express :3000) ──▶ db (PostgreSQL :5432)
```

## Prerequisites

- **Podman** with the **`podman compose`** command (Podman Desktop on Windows/macOS, or Podman on Linux). `podman compose` requires either the `podman-compose` provider or a Compose provider installed alongside Podman.
- Nothing else — no host-installed Node.js, database, or build tooling is required.

## Run

From the repository root:

```bash
podman compose up --build
```

Then open **http://localhost:8080**.

The API is reachable (for inspection) through the same origin at
`http://localhost:8080/api/tasks`.

To stop and remove containers:

```bash
podman compose down
```

To also delete the database volume (reset all data):

```bash
podman compose down -v
```

## Features

- **Accounts & authentication** — email/password sign-up, login, logout.
- **Email verification** — a link is emailed on sign-up (via SMTP); accounts cannot use the app until verified. Links expire after 24 hours, are single-use, and can be re-requested.
- **Teams** — tickets are grouped by team. Any verified user can view and manage all teams via the **Teams** screen (and quick-switch in the sidebar): create, rename, and delete. Team names are trimmed, non-empty, and unique case-insensitively. A team cannot be deleted while it still contains tickets **or epics** — the UI shows a clear message and no cascade occurs.
- **Epics** — a separate **Epics** screen provides epic CRUD. Each epic belongs to exactly one team, fixed at creation (the team cannot be changed later). Epic titles are non-empty after trimming. An epic cannot be deleted while tickets reference it (clear validation message).
- **Tickets** — full CRUD with fields: **type** (`bug` / `feature` / `fix`), **state** (5-step workflow), **title**, **body** (required), optional **epic**, plus server-set **created by / created at / modified at**. A ticket may reference one epic, restricted to epics of the **same team** (enforced by the backend). Tickets are shared across all verified users.
- **Kanban board** — the primary screen for a selected team: exactly five state columns in workflow order (New → Ready for Implementation → In Progress → Ready for Acceptance → Done). Cards show title, type, and epic. **Drag a card between any two columns** to change its state; the change persists immediately, and if the update fails the card returns to its previous column and an error is shown. Within a column, cards are ordered most-recently-modified first. **Filter** by type and epic and **search** titles (case-insensitive substring); filters combine with AND. Columns scroll internally so the board stays usable with 100+ tickets.
- **Ticket detail** — click a card to open a modal showing every field (including created by / timestamps) and to edit type, team, epic, title, body, and state. Deleting requires explicit confirmation. Changing a ticket's team clears its epic selection.
- Modified-at reflects the latest real field/state change; saving unchanged values does not advance it.
- **Comments** — authenticated users can comment on a ticket (author, body, timestamp). Comments show oldest-first in the ticket modal, are immutable, and adding one does **not** change the ticket's modified timestamp or board ordering. Deleting a ticket removes its comments.
- Data persists in PostgreSQL across restarts (stored in the `db-data` volume).
- **Stretch features** — password reset (email link → reset screen), edit/delete your own comments, per-ticket activity history (field/state changes) shown in the ticket modal, and virtualized board columns for smooth rendering with many tickets.

> **Ticket visibility:** because teams are shared among all verified users, tickets within a team are visible to and manageable by every verified user.

## Getting started (empty database)

A freshly initialized database contains **no** users, teams, epics, tickets, or
comments — the startup path does not load any sample or seed data. Create your
first account and data through the app:

1. Open http://localhost:8080 and **Sign up** with an email and password (≥ 8 chars).
2. Retrieve the verification link. It is emailed via SMTP **and always written to
   the API logs**, so verification works even without a reachable relay:

   ```bash
   podman compose logs api | grep "Verification link"
   ```

3. Open that link (`/verify?token=…`) to verify the account, then **log in**.
4. Create a team, then add epics and tickets.

## Authentication & configuration

Authentication is local (email + password); no SSO. Passwords are hashed with
**Argon2id** and never stored in plain text. Sessions use a JWT returned at
login and sent as `Authorization: Bearer <token>`.

Configuration and secrets are supplied via environment variables (or an
untracked `.env` file — see [.env.example](.env.example)); no real credentials
are committed. Every value has a dev-only default in [compose.yaml](compose.yaml),
so a clean checkout boots with no `.env`. To override, copy `.env.example` to
`.env` (git-ignored) and edit it, or export the variables in your shell.

The API tier reads:

| Variable | Default | Purpose |
|----------|---------|---------|
| `JWT_SECRET` | `change-me-in-production` | Signs session tokens — **override in production** |
| `JWT_TTL` | `7d` | Session lifetime |
| `APP_BASE_URL` | `http://localhost:8080` | Base URL used to build verification links |
| `TOKEN_TTL_HOURS` | `24` | Verification-token lifetime |
| `PASSWORD_RESET_TTL_HOURS` | `1` | Password-reset-token lifetime |
| `SMTP_HOST` | `relay1.dataart.com` | SMTP relay host |
| `SMTP_PORT` | `25` | SMTP port |
| `SMTP_SECURE` | `false` | Use TLS on connect |
| `SMTP_USER` / `SMTP_PASS` | _(unset)_ | Set only if the relay requires auth |
| `MAIL_FROM` | `no-reply@dataart.com` | From address |

## Persistence & data integrity

- All create/update/delete operations go through the HTTP API and are persisted
  in PostgreSQL. The browser holds only the bearer token (in `localStorage`);
  it is **not** the system of record — all application data lives in the RDBMS.
- Referential integrity is enforced with database constraints (foreign keys,
  `NOT NULL`, `CHECK`, unique indexes) **and** server-side validation.
- HTTP status codes: `400` validation, `401` authentication, `404` missing
  record, `409` conflict (deleting a team with tickets/epics, or an epic still
  referenced by tickets), `201`/`204` for success.
- Identifiers are database-generated numeric values. Timestamps are ISO-8601 in
  UTC (e.g. `2026-07-07T11:21:54.230Z`).
- Auth is a bearer token sent in the `Authorization` header — never in a URL.
  The only token in a URL is the single-use email-verification token.
- No concurrent-edit conflict detection: last successful write wins.
- Schema creation is automated and repeatable: the API runs idempotent
  initialization on startup. **A fresh database starts empty** — no sample or
  seed data is loaded.

## HTTP API

Base path: `/api`. All `/api/tasks`, `/api/teams`, and `/api/epics` endpoints require `Authorization: Bearer <token>`.

**Public (no auth):**

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/health` | Health probe |
| `POST` | `/api/auth/signup` | Register — body: `{ email, password }` (password ≥ 8 chars) |
| `POST` | `/api/auth/login` | Log in — body: `{ email, password }` → `{ token, user }` |
| `POST` | `/api/auth/logout` | Log out (client discards the token) |
| `POST` | `/api/auth/verify` | Verify email — body: `{ token }` |
| `POST` | `/api/auth/resend` | Resend verification — body: `{ email }` |
| `POST` | `/api/auth/forgot-password` | Request a password reset — body: `{ email }` |
| `POST` | `/api/auth/reset-password` | Reset password — body: `{ token, password }` |

**Protected (Bearer token required):**

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/auth/me` | Current user |
| `GET` | `/api/teams` | List teams with ticket counts |
| `POST` | `/api/teams` | Create a team — body: `{ name }` |
| `PUT` | `/api/teams/:id` | Rename a team — body: `{ name }` |
| `DELETE` | `/api/teams/:id` | Delete a team (blocked with **409** while it has tickets or epics) |
| `GET` | `/api/epics` | List epics; filter with `?team_id=` (with ticket counts) |
| `GET` | `/api/epics/:id` | Get an epic |
| `POST` | `/api/epics` | Create an epic — body: `{ team_id, title, description? }` |
| `PUT` | `/api/epics/:id` | Update an epic — body: any of `{ title, description }` (team is immutable) |
| `DELETE` | `/api/epics/:id` | Delete an epic (blocked with **409** while tickets reference it) |
| `GET` | `/api/tasks` | List tickets; filter with `?team_id=` (most recently modified first) |
| `GET` | `/api/tasks/:id` | Get a ticket (all fields + `created_by_email`) |
| `POST` | `/api/tasks` | Create a ticket — body: `{ title, body, type, team_id, state?, epic_id? }` |
| `PUT` | `/api/tasks/:id` | Update a ticket (partial) — body: any of `{ title, body, type, state, team_id, epic_id }` |
| `DELETE` | `/api/tasks/:id` | Delete a ticket (comments cascade) |
| `GET` | `/api/tasks/:id/comments` | List a ticket's comments (oldest first) |
| `POST` | `/api/tasks/:id/comments` | Add a comment — body: `{ body }` (non-empty) |
| `PUT` | `/api/tasks/:id/comments/:commentId` | Edit own comment — body: `{ body }` (author only) |
| `DELETE` | `/api/tasks/:id/comments/:commentId` | Delete own comment (author only) |
| `GET` | `/api/tasks/:id/activity` | Ticket change history (newest first) |

**Ticket fields** — `type` ∈ `bug|feature|fix`; `state` ∈ `new|ready_for_implementation|in_progress|ready_for_acceptance|done` (UI shows spaced labels); `title` and `body` non-empty after trimming; `epic_id` may be `null` or reference an epic in the ticket's **own team**; `created_by`, `created_at`, `updated_at` (modified) are server-set in UTC. All enum values and references are validated server-side. Team names must be non-empty after trimming and unique case-insensitively; epic titles non-empty after trimming.

### Example

```bash
# (Sign up and verify the account first — see "Getting started" above.)

# Log in and capture the token
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"your-password"}' | \
  sed -n 's/.*"token":"\([^"]*\)".*/\1/p')

# Create a team, then read back its id
curl -s -X POST http://localhost:8080/api/teams \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d '{"name":"Platform"}'
TEAM_ID=$(curl -s http://localhost:8080/api/teams -H "Authorization: Bearer $TOKEN" \
  | sed -n 's/.*"id":"\([0-9]*\)".*/\1/p' | head -1)

# Create a ticket in that team
curl -X POST http://localhost:8080/api/tasks \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d "{\"title\":\"Write the report\",\"body\":\"Q3 summary\",\"type\":\"feature\",\"team_id\":$TEAM_ID}"
```

## Testing

Automated tests run **inside the `api` container**, so no host-installed
runtime is needed beyond Podman/Docker. With the stack running:

```bash
podman compose exec api npm test
```

- [backend/test/auth.test.js](backend/test/auth.test.js) — backend business logic:
  Argon2id password hashing/verification, email normalization, and JWT
  sign/verify (with tamper rejection).
- [backend/test/api-flow.test.js](backend/test/api-flow.test.js) — end-to-end **API flow**:
  sign-up → email verification (single-use token) → login → create team →
  create ticket, plus the `401` (unauthenticated), `403` (unverified login),
  and `409` (delete team with tickets) guards. The test cleans up the data it
  creates, so the database is left as it was.
- [backend/test/stretch-flow.test.js](backend/test/stretch-flow.test.js) — stretch
  features: password reset (single-use token), comment edit/delete, and ticket
  activity history. Also self-cleaning.

## Non-functional notes

- **Security** — all business endpoints require a bearer token; passwords are
  Argon2id-hashed; every enum/reference is validated server-side; secrets are
  injected via env/`.env` (never committed), and the database is not exposed
  outside the container network.
- **Reliability** — application data lives in PostgreSQL on a named volume, so a
  browser refresh (the session is restored from the token via `/api/auth/me`)
  or a container restart preserves all data.
- **Usability** — loading, empty, success, and error states are shown across the
  auth screens, board, and management screens.
- **Compatibility** — a standard React SPA using widely supported browser APIs;
  works on current desktop Chrome, Edge, and Firefox.

## Project layout

```
.
├── compose.yaml           # Orchestrates the three tiers
├── backend/               # Application / API tier (Node + Express)
│   ├── Containerfile
│   └── src/
│       ├── index.js           # App entry, routing, auth gate, error handling
│       ├── db.js              # Pool, startup wait, schema init (no seed)
│       ├── auth.js            # Argon2id hashing, JWT, token generation
│       ├── mailer.js          # SMTP transport, verification email
│       ├── middleware/authenticate.js  # Bearer-JWT guard
│       ├── routes/
│       │   ├── auth.js        # signup / login / logout / verify / resend / me
│       │   ├── teams.js       # team CRUD + delete guard (tickets & epics)
│       │   ├── epics.js       # epic CRUD + delete guard
│       │   └── tasks.js       # team-scoped ticket CRUD + epic reference + comments
│       └── (test/)            # auth.test.js (unit) + api-flow.test.js (integration)
└── frontend/              # Presentation tier (React SPA → nginx)
    ├── Containerfile      # Multi-stage: build SPA, serve via nginx
    ├── nginx.conf         # Static hosting + /api reverse proxy
    └── src/
        ├── App.jsx            # Auth gate + routing (/verify)
        ├── api.js             # API client, token storage
        ├── constants.js       # Ticket type/state enums + UI labels
        └── components/        # Login, Signup, VerifyEmail, ForgotPassword,
                               #   ResetPassword, Workspace, BoardView, EpicsView,
                               #   TeamsView, TeamsPanel, TaskForm, TaskColumn,
                               #   TicketCard, TicketModal, VirtualCardList
```

## Local development (optional)

Containers via `podman compose` are the supported path. If you want hot-reload while developing:

```bash
# Terminal 1 — database
podman compose up db

# Terminal 2 — API (SMTP optional; the verification link is logged regardless)
cd backend && npm install && \
  DATABASE_URL=postgres://tasktracker:tasktracker@localhost:5432/tasktracker \
  JWT_SECRET=dev-secret APP_BASE_URL=http://localhost:5173 npm start

# Terminal 3 — SPA (proxies /api to localhost:3000)
cd frontend && npm install && npm run dev
```

> Note: local dev requires the `db` port to be published. The committed compose file keeps the database internal for security; add a `ports: ["5432:5432"]` mapping to the `db` service locally if you need direct access.
