// Thin client for the application/API tier. All calls go through /api,
// which nginx reverse-proxies to the backend container.
const AUTH_BASE = "/api/auth";
const TASKS_BASE = "/api/tasks";
const TEAMS_BASE = "/api/teams";
const EPICS_BASE = "/api/epics";
const TOKEN_KEY = "tt_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

function authHeaders() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function handle(res) {
  if (res.status === 204) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      body.error || (body.errors && body.errors.join(", ")) || "Request failed"
    );
    err.status = res.status;
    err.code = body.code;
    throw err;
  }
  return body;
}

function jsonBody(payload, extraHeaders = {}) {
  return {
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(payload),
  };
}

export const auth = {
  signup: (email, password) =>
    fetch(`${AUTH_BASE}/signup`, {
      method: "POST",
      ...jsonBody({ email, password }),
    }).then(handle),
  login: (email, password) =>
    fetch(`${AUTH_BASE}/login`, {
      method: "POST",
      ...jsonBody({ email, password }),
    }).then(handle),
  logout: () =>
    fetch(`${AUTH_BASE}/logout`, {
      method: "POST",
      headers: authHeaders(),
    }).then(handle),
  verify: (token) =>
    fetch(`${AUTH_BASE}/verify`, {
      method: "POST",
      ...jsonBody({ token }),
    }).then(handle),
  resend: (email) =>
    fetch(`${AUTH_BASE}/resend`, {
      method: "POST",
      ...jsonBody({ email }),
    }).then(handle),
  forgotPassword: (email) =>
    fetch(`${AUTH_BASE}/forgot-password`, {
      method: "POST",
      ...jsonBody({ email }),
    }).then(handle),
  resetPassword: (token, password) =>
    fetch(`${AUTH_BASE}/reset-password`, {
      method: "POST",
      ...jsonBody({ token, password }),
    }).then(handle),
  me: () => fetch(`${AUTH_BASE}/me`, { headers: authHeaders() }).then(handle),
};

export const teams = {
  list: () => fetch(TEAMS_BASE, { headers: authHeaders() }).then(handle),
  create: (name) =>
    fetch(TEAMS_BASE, {
      method: "POST",
      ...jsonBody({ name }, authHeaders()),
    }).then(handle),
  rename: (id, name) =>
    fetch(`${TEAMS_BASE}/${id}`, {
      method: "PUT",
      ...jsonBody({ name }, authHeaders()),
    }).then(handle),
  remove: (id) =>
    fetch(`${TEAMS_BASE}/${id}`, {
      method: "DELETE",
      headers: authHeaders(),
    }).then(handle),
};

export const epics = {
  list: (teamId) =>
    fetch(teamId ? `${EPICS_BASE}?team_id=${teamId}` : EPICS_BASE, {
      headers: authHeaders(),
    }).then(handle),
  create: (epic) =>
    fetch(EPICS_BASE, {
      method: "POST",
      ...jsonBody(epic, authHeaders()),
    }).then(handle),
  update: (id, patch) =>
    fetch(`${EPICS_BASE}/${id}`, {
      method: "PUT",
      ...jsonBody(patch, authHeaders()),
    }).then(handle),
  remove: (id) =>
    fetch(`${EPICS_BASE}/${id}`, {
      method: "DELETE",
      headers: authHeaders(),
    }).then(handle),
};

export const api = {
  list: (teamId) =>
    fetch(teamId ? `${TASKS_BASE}?team_id=${teamId}` : TASKS_BASE, {
      headers: authHeaders(),
    }).then(handle),
  create: (task) =>
    fetch(TASKS_BASE, {
      method: "POST",
      ...jsonBody(task, authHeaders()),
    }).then(handle),
  update: (id, patch) =>
    fetch(`${TASKS_BASE}/${id}`, {
      method: "PUT",
      ...jsonBody(patch, authHeaders()),
    }).then(handle),
  remove: (id) =>
    fetch(`${TASKS_BASE}/${id}`, {
      method: "DELETE",
      headers: authHeaders(),
    }).then(handle),
};

export const comments = {
  list: (ticketId) =>
    fetch(`${TASKS_BASE}/${ticketId}/comments`, {
      headers: authHeaders(),
    }).then(handle),
  create: (ticketId, body) =>
    fetch(`${TASKS_BASE}/${ticketId}/comments`, {
      method: "POST",
      ...jsonBody({ body }, authHeaders()),
    }).then(handle),
  update: (ticketId, commentId, body) =>
    fetch(`${TASKS_BASE}/${ticketId}/comments/${commentId}`, {
      method: "PUT",
      ...jsonBody({ body }, authHeaders()),
    }).then(handle),
  remove: (ticketId, commentId) =>
    fetch(`${TASKS_BASE}/${ticketId}/comments/${commentId}`, {
      method: "DELETE",
      headers: authHeaders(),
    }).then(handle),
};

export const activity = {
  list: (ticketId) =>
    fetch(`${TASKS_BASE}/${ticketId}/activity`, {
      headers: authHeaders(),
    }).then(handle),
};
