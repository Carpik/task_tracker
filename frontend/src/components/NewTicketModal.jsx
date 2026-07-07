import { useEffect, useState } from "react";
import { api, epics as epicsApi } from "../api.js";
import { TYPES } from "../constants.js";

// Create-ticket dialog opened from the board's "+ New ticket" button.
export default function NewTicketModal({ teamId, onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState("feature");
  const [epicId, setEpicId] = useState("");
  const [epicOptions, setEpicOptions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    epicsApi
      .list(teamId)
      .then((list) => active && setEpicOptions(list))
      .catch(() => active && setEpicOptions([]));
    return () => {
      active = false;
    };
  }, [teamId]);

  async function save() {
    if (!title.trim() || !body.trim()) {
      setError("Title and body are required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.create({
        title: title.trim(),
        body: body.trim(),
        type,
        team_id: Number(teamId),
        epic_id: epicId ? Number(epicId) : null,
      });
      onCreated();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>New ticket</h2>
          <button className="link" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {error && <div className="banner error">{error}</div>}

        <div className="field">
          <label>Title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>Body</label>
          <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <div className="field-row">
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
        </div>

        <div className="modal-actions">
          <button onClick={save} disabled={busy}>
            {busy ? "Creating…" : "Create ticket"}
          </button>
          <button className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
