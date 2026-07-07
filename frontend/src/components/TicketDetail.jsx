import { useEffect, useState } from "react";
import {
  api,
  epics as epicsApi,
  comments as commentsApi,
  activity as activityApi,
} from "../api.js";
import { TYPES, STATES, typeLabel, stateLabel } from "../constants.js";

function utc(ts) {
  if (!ts) return "—";
  return (
    new Date(ts).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "UTC",
    }) + " UTC"
  );
}

function shortTime(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

const FIELD_LABELS = {
  title: "title",
  body: "body",
  type: "type",
  state: "state",
  team_id: "team",
  epic_id: "epic",
};

function activityValue(field, value) {
  if (value == null || value === "") return "none";
  if (field === "state") return stateLabel(value);
  if (field === "type") return typeLabel(value);
  return value;
}

// Full-page ticket detail / edit view.
export default function TicketDetail({
  ticket,
  teams,
  teamName,
  currentUserEmail,
  onBack,
  onSaved,
  onDeleted,
}) {
  const [type, setType] = useState(ticket.type);
  const [teamId, setTeamId] = useState(String(ticket.team_id));
  const [epicId, setEpicId] = useState(ticket.epic_id ? String(ticket.epic_id) : "");
  const [title, setTitle] = useState(ticket.title);
  const [body, setBody] = useState(ticket.body);
  const [state, setState] = useState(ticket.state);

  const [epicOptions, setEpicOptions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const [commentList, setCommentList] = useState([]);
  const [newComment, setNewComment] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editCommentBody, setEditCommentBody] = useState("");

  const [activityList, setActivityList] = useState([]);

  useEffect(() => {
    let active = true;
    commentsApi.list(ticket.id).then((l) => active && setCommentList(l)).catch(() => {});
    activityApi.list(ticket.id).then((l) => active && setActivityList(l)).catch(() => {});
    return () => {
      active = false;
    };
  }, [ticket.id]);

  useEffect(() => {
    let active = true;
    epicsApi
      .list(teamId)
      .then((l) => active && setEpicOptions(l))
      .catch(() => active && setEpicOptions([]));
    return () => {
      active = false;
    };
  }, [teamId]);

  function handleTeamChange(e) {
    setTeamId(e.target.value);
    setEpicId("");
  }

  async function save() {
    if (!title.trim() || !body.trim()) {
      setError("Title and body are required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.update(ticket.id, {
        type,
        team_id: Number(teamId),
        epic_id: epicId ? Number(epicId) : null,
        title: title.trim(),
        body: body.trim(),
        state,
      });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function remove() {
    if (
      !window.confirm(
        "Delete this ticket? This also deletes its comments and cannot be undone."
      )
    )
      return;
    setBusy(true);
    setError(null);
    try {
      await api.remove(ticket.id);
      onDeleted();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function addComment(e) {
    e.preventDefault();
    if (!newComment.trim()) return;
    setCommentBusy(true);
    try {
      const created = await commentsApi.create(ticket.id, newComment.trim());
      setCommentList((prev) => [...prev, created]);
      setNewComment("");
    } catch (err) {
      setError(err.message);
    } finally {
      setCommentBusy(false);
    }
  }

  async function saveEditComment(e) {
    e.preventDefault();
    if (!editCommentBody.trim()) return;
    setCommentBusy(true);
    try {
      const updated = await commentsApi.update(ticket.id, editingCommentId, editCommentBody.trim());
      setCommentList((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setEditingCommentId(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setCommentBusy(false);
    }
  }

  async function deleteComment(c) {
    if (!window.confirm("Delete this comment?")) return;
    try {
      await commentsApi.remove(ticket.id, c.id);
      setCommentList((prev) => prev.filter((x) => x.id !== c.id));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="ticket-detail">
      <button className="link detail-back" onClick={onBack}>
        ← Back to {teamName}
      </button>

      <div className="detail-head">
        <div>
          <div className="detail-meta">
            TCK-{ticket.id} · Created by {ticket.created_by_email || "unknown"} ·
            Created {utc(ticket.created_at)} · Modified {utc(ticket.updated_at)}
          </div>
          <h1 className="detail-title">{ticket.title}</h1>
        </div>
        <div className="detail-actions">
          <button className="secondary" onClick={remove} disabled={busy}>
            Delete
          </button>
          <button onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      {error && <div className="banner error">{error}</div>}

      <div className="detail-grid">
        <div className="detail-panel">
          <div className="field-row">
            <div className="field">
              <label>Team</label>
              <select value={teamId} onChange={handleTeamChange}>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Type</label>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>State</label>
              <select value={state} onChange={(e) => setState(e.target.value)}>
                {STATES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label>Epic</label>
            <select value={epicId} onChange={(e) => setEpicId(e.target.value)}>
              <option value="">No epic</option>
              {epicOptions.map((epic) => (
                <option key={epic.id} value={epic.id}>
                  {epic.title}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="field">
            <label>Body</label>
            <textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>

          <div className="detail-activity">
            <h3>Activity</h3>
            {activityList.length === 0 ? (
              <p className="empty">No changes recorded yet.</p>
            ) : (
              <ul className="activity-list">
                {activityList.map((a) => (
                  <li key={a.id} className="activity-item">
                    <span className="activity-text">
                      <strong>{a.actor_email || "someone"}</strong> changed{" "}
                      <strong>{FIELD_LABELS[a.field] || a.field}</strong> from{" "}
                      <em>{activityValue(a.field, a.old_value)}</em> to{" "}
                      <em>{activityValue(a.field, a.new_value)}</em>
                    </span>
                    <span className="activity-date">{shortTime(a.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <aside className="detail-panel comments-panel">
          <div className="comments-head">
            <h2>Comments</h2>
            <span className="count">{commentList.length}</span>
          </div>

          {commentList.length === 0 ? (
            <p className="empty">No comments yet.</p>
          ) : (
            <ul className="comment-list">
              {commentList.map((c) => (
                <li key={c.id} className="comment">
                  <div className="comment-meta">
                    <span className="comment-author">{c.author_email || "unknown"}</span>
                    <span className="comment-date">
                      {shortTime(c.created_at)}
                      {c.updated_at ? " · edited" : ""}
                    </span>
                  </div>
                  {editingCommentId === c.id ? (
                    <form className="comment-form" onSubmit={saveEditComment}>
                      <textarea
                        rows={2}
                        value={editCommentBody}
                        onChange={(e) => setEditCommentBody(e.target.value)}
                        aria-label="Edit comment"
                        autoFocus
                      />
                      <div className="card-actions">
                        <button type="submit" disabled={commentBusy || !editCommentBody.trim()}>
                          Save
                        </button>
                        <button type="button" className="secondary" onClick={() => setEditingCommentId(null)}>
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="comment-body">{c.body}</div>
                      {c.author_email === currentUserEmail && (
                        <div className="card-actions">
                          <button
                            className="link"
                            onClick={() => {
                              setEditingCommentId(c.id);
                              setEditCommentBody(c.body);
                            }}
                          >
                            Edit
                          </button>
                          <button className="link danger" onClick={() => deleteComment(c)}>
                            Delete
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          <form className="comment-form add-comment" onSubmit={addComment}>
            <label>Add comment</label>
            <textarea
              rows={3}
              placeholder="Write a comment…"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              aria-label="New comment"
            />
            <button type="submit" disabled={commentBusy || !newComment.trim()}>
              {commentBusy ? "Posting…" : "Post comment"}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
