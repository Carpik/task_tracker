import { useEffect, useState } from "react";
import { epics as epicsApi } from "../api.js";

function modifiedLabel(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Epic management: a table of epics with a side editor panel (create/edit).
export default function EpicsView({ teamId, teams = [], onSelectTeam, onLogout }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [mode, setMode] = useState("idle"); // 'idle' | 'create' | 'edit'
  const [editId, setEditId] = useState(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  function handleError(err) {
    if (err.status === 401) {
      onLogout();
      return;
    }
    setError(err.message);
  }

  async function load() {
    if (!teamId) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      setItems(await epicsApi.list(teamId));
      setError(null);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    setMode("idle");
  }, [teamId]);

  function openCreate() {
    setMode("create");
    setEditId(null);
    setTitle("");
    setDescription("");
  }

  function openEdit(epic) {
    setMode("edit");
    setEditId(epic.id);
    setTitle(epic.title);
    setDescription(epic.description || "");
  }

  async function save(e) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      if (mode === "create") {
        await epicsApi.create({
          team_id: teamId,
          title: title.trim(),
          description: description.trim(),
        });
      } else {
        await epicsApi.update(editId, {
          title: title.trim(),
          description: description.trim(),
        });
      }
      setError(null);
      setMode("idle");
      await load();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove(epic) {
    if (!window.confirm(`Delete epic "${epic.title}"?`)) return;
    try {
      await epicsApi.remove(epic.id);
      setError(null);
      if (editId === epic.id) setMode("idle");
      await load();
    } catch (err) {
      handleError(err);
    }
  }

  if (!teamId) {
    return (
      <div className="mgmt-screen">
        <h2>Epics</h2>
        <div className="banner">
          No teams yet. Create one on the <strong>Teams</strong> screen first.
        </div>
      </div>
    );
  }

  return (
    <div className="mgmt-screen">
      <div className="mgmt-header">
        <div>
          <h2>Epics</h2>
          <div className="team-picker">
            <label>Team</label>
            <select value={teamId} onChange={(e) => onSelectTeam(e.target.value)}>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button className="new-ticket" onClick={openCreate}>
          + Create epic
        </button>
      </div>

      {error && <div className="banner error">{error}</div>}

      <div className="detail-grid">
        <div className="table-card">
          {loading ? (
            <div className="banner">Loading…</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th className="num">Tickets</th>
                  <th>Modified</th>
                  <th className="actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 && (
                  <tr>
                    <td colSpan={4} className="empty">
                      No epics in this team yet
                    </td>
                  </tr>
                )}
                {items.map((epic) => (
                  <tr key={epic.id}>
                    <td>
                      <div className="epic-title-cell">{epic.title}</div>
                      {epic.description && (
                        <div className="epic-desc-cell">{epic.description}</div>
                      )}
                    </td>
                    <td className="num">{epic.ticket_count}</td>
                    <td className="muted">{modifiedLabel(epic.updated_at)}</td>
                    <td className="actions-col">
                      <div className="row-actions">
                        <button className="sm" onClick={() => openEdit(epic)}>
                          Edit
                        </button>
                        <button
                          className="icon-btn"
                          onClick={() => remove(epic)}
                          disabled={epic.ticket_count > 0}
                          title={
                            epic.ticket_count > 0
                              ? "Delete is disabled while tickets reference the epic"
                              : "Delete epic"
                          }
                        >
                          ✕
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="table-note">
            Delete is disabled while tickets reference the epic.
          </p>
        </div>

        <aside className="detail-panel">
          {mode === "idle" ? (
            <p className="editor-empty">
              Select an epic to edit, or <button className="link" onClick={openCreate}>create one</button>.
            </p>
          ) : (
            <form onSubmit={save}>
              <h2>{mode === "create" ? "Create epic" : "Edit epic"}</h2>
              <div className="field">
                <label>Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
              </div>
              <div className="field">
                <label>Description (optional)</label>
                <textarea
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="secondary" onClick={() => setMode("idle")}>
                  Cancel
                </button>
                <button type="submit" disabled={busy || !title.trim()}>
                  {busy ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
