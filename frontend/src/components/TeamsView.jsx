import { useState } from "react";

function modifiedLabel(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString())
    return "Today " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Team management table: name, ticket/epic counts, modified, actions.
export default function TeamsView({ teams, onCreate, onRename, onDelete, error }) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");

  async function create(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const ok = await onCreate(name.trim());
    setBusy(false);
    if (ok) {
      setName("");
      setShowCreate(false);
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!editName.trim()) return;
    setBusy(true);
    const ok = await onRename(editingId, editName.trim());
    setBusy(false);
    if (ok) setEditingId(null);
  }

  return (
    <div className="mgmt-screen">
      <div className="mgmt-header">
        <div>
          <h2>Teams</h2>
          <p className="mgmt-sub">All verified users can view and manage all teams.</p>
        </div>
        <button className="new-ticket" onClick={() => setShowCreate(true)}>
          + Create team
        </button>
      </div>

      {error && <div className="banner error">{error}</div>}

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th className="num">Tickets</th>
              <th className="num">Epics</th>
              <th>Modified</th>
              <th className="actions-col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {teams.length === 0 && (
              <tr>
                <td colSpan={5} className="empty">
                  No teams yet
                </td>
              </tr>
            )}
            {teams.map((team) => {
              const locked = team.ticket_count > 0 || team.epic_count > 0;
              return (
                <tr key={team.id}>
                  <td className="name-cell">
                    {editingId === team.id ? (
                      <form onSubmit={saveEdit} className="inline-edit">
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          aria-label="Team name"
                          autoFocus
                        />
                        <button type="submit" className="link" disabled={busy || !editName.trim()}>
                          Save
                        </button>
                        <button type="button" className="link" onClick={() => setEditingId(null)}>
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <strong>{team.name}</strong>
                    )}
                  </td>
                  <td className="num">{team.ticket_count}</td>
                  <td className="num">{team.epic_count}</td>
                  <td className="muted">{modifiedLabel(team.updated_at)}</td>
                  <td className="actions-col">
                    <div className="row-actions">
                      <button
                        className="secondary sm"
                        onClick={() => {
                          setEditingId(team.id);
                          setEditName(team.name);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        className="secondary sm"
                        onClick={() => onDelete(team)}
                        disabled={locked}
                        title={
                          locked
                            ? "Delete is disabled while a team contains tickets or epics"
                            : "Delete team"
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="table-note">
          Delete is disabled while a team contains tickets or epics.
        </p>
      </div>

      {showCreate && (
        <div className="modal-overlay" onClick={() => setShowCreate(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Create team</h2>
              <button className="link" onClick={() => setShowCreate(false)} aria-label="Close">
                ✕
              </button>
            </div>
            <form onSubmit={create}>
              <div className="field">
                <label>Team name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Platform Engineering"
                  autoFocus
                />
              </div>
              <div className="modal-actions">
                <button type="submit" disabled={busy || !name.trim()}>
                  {busy ? "Creating…" : "Create"}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setShowCreate(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
