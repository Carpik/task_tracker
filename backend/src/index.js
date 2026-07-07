import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.js";
import { tasksRouter } from "./routes/tasks.js";
import { teamsRouter } from "./routes/teams.js";
import { epicsRouter } from "./routes/epics.js";
import { authenticate } from "./middleware/authenticate.js";
import { waitForDatabase, initSchema } from "./db.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Public: liveness/readiness probe.
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

// Public auth endpoints: sign-up, login, logout, email verification, resend.
app.use("/api/auth", authRouter);

// Protected business endpoints: everything below requires a valid session.
app.use("/api/teams", authenticate, teamsRouter);
app.use("/api/epics", authenticate, epicsRouter);
app.use("/api/tasks", authenticate, tasksRouter);

// Central error handler.
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

async function start() {
  await waitForDatabase();
  await initSchema();
  app.listen(PORT, () => {
    console.log(`Task Tracker API listening on port ${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start API:", err);
  process.exit(1);
});
