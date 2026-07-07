import { useEffect, useMemo, useState } from "react";
import { api, epics as epicsApi } from "../api.js";
import { STATES, TYPES } from "../constants.js";
import TaskColumn from "./TaskColumn.jsx";
import TicketDetail from "./TicketDetail.jsx";
import NewTicketModal from "./NewTicketModal.jsx";

const LIST_HEIGHT = Math.max(
  300,
  (typeof window !== "undefined" ? window.innerHeight : 900) - 380
);

export default function BoardView({
  teamId,
  teams,
  onSelectTeam,
  currentUserEmail,
  onLogout,
  onTicketsChanged,
}) {
  const [tickets, setTickets] = useState([]);
  const [epics, setEpics] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [openTicketId, setOpenTicketId] = useState(null);
  const [showNew, setShowNew] = useState(false);

  const [filterType, setFilterType] = useState("");
  const [filterEpic, setFilterEpic] = useState("");
  const [search, setSearch] = useState("");

  function handleError(err) {
    if (err.status === 401) {
      onLogout();
      return;
    }
    setError(err.message);
  }

  async function load() {
    if (!teamId) return;
    setLoading(true);
    try {
      const [taskData, epicData] = await Promise.all([
        api.list(teamId),
        epicsApi.list(teamId),
      ]);
      setTickets(taskData);
      setEpics(epicData);
      setError(null);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    setFilterType("");
    setFilterEpic("");
    setSearch("");
  }, [teamId]);

  function handleDragStart(e, ticket) {
    e.dataTransfer.setData("text/plain", String(ticket.id));
    e.dataTransfer.effectAllowed = "move";
  }

  // Drag-and-drop state change — optimistic, persisted, reverted on failure.
  async function handleDropState(e, newState) {
    const id = Number(e.dataTransfer.getData("text/plain"));
    const ticket = tickets.find((t) => t.id === id);
    if (!ticket || ticket.state === newState) return;

    const prevState = ticket.state;
    const nowIso = new Date().toISOString();
    setTickets((prev) =>
      prev.map((t) => (t.id === id ? { ...t, state: newState, updated_at: nowIso } : t))
    );
    try {
      const updated = await api.update(id, { state: newState });
      setTickets((prev) => prev.map((t) => (t.id === id ? updated : t)));
      setError(null);
      onTicketsChanged && onTicketsChanged();
    } catch (err) {
      setTickets((prev) =>
        prev.map((t) => (t.id === id ? { ...t, state: prevState } : t))
      );
      handleError(err);
    }
  }

  async function handleCreated() {
    setShowNew(false);
    await load();
    onTicketsChanged && onTicketsChanged();
  }

  async function handleSaved() {
    setOpenTicketId(null);
    await load();
    onTicketsChanged && onTicketsChanged();
  }

  async function handleDeleted() {
    setOpenTicketId(null);
    await load();
    onTicketsChanged && onTicketsChanged();
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets
      .filter((t) => {
        if (filterType && t.type !== filterType) return false;
        if (filterEpic === "none" && t.epic_id != null) return false;
        if (filterEpic && filterEpic !== "none" && String(t.epic_id) !== String(filterEpic))
          return false;
        if (q && !t.title.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
  }, [tickets, filterType, filterEpic, search]);

  const openTicket = tickets.find((t) => t.id === openTicketId) || null;
  const filtersActive = filterType || filterEpic || search.trim();

  if (!teamId) {
    return (
      <div className="banner">
        No teams yet. Create one on the <strong>Teams</strong> screen to get started.
      </div>
    );
  }

  // Full-page ticket detail replaces the board while a ticket is open.
  if (openTicket) {
    const teamName =
      (teams.find((t) => String(t.id) === String(teamId)) || {}).name || "board";
    return (
      <TicketDetail
        ticket={openTicket}
        teams={teams}
        teamName={teamName}
        currentUserEmail={currentUserEmail}
        onBack={() => setOpenTicketId(null)}
        onSaved={handleSaved}
        onDeleted={handleDeleted}
      />
    );
  }

  return (
    <>
      <div className="board-toolbar">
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
        <button className="new-ticket" onClick={() => setShowNew(true)}>
          + New ticket
        </button>
      </div>

      <div className="filter-bar">
        <div className="filter-field">
          <label>Search</label>
          <input
            type="search"
            placeholder="Search title…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search ticket title"
          />
        </div>
        <div className="filter-field">
          <label>Type</label>
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)}>
            <option value="">All types</option>
            {TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="filter-field">
          <label>Epic</label>
          <select value={filterEpic} onChange={(e) => setFilterEpic(e.target.value)}>
            <option value="">All epics</option>
            <option value="none">No epic</option>
            {epics.map((epic) => (
              <option key={epic.id} value={epic.id}>
                {epic.title}
              </option>
            ))}
          </select>
        </div>
        {filtersActive && (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setFilterType("");
              setFilterEpic("");
              setSearch("");
            }}
          >
            Clear
          </button>
        )}
        <span className="filter-count">
          {visible.length} ticket{visible.length === 1 ? "" : "s"}
        </span>
      </div>

      {error && <div className="banner error">{error}</div>}
      {loading ? (
        <div className="banner">Loading…</div>
      ) : (
        <div className="board board-states">
          {STATES.map((col) => (
            <TaskColumn
              key={col.key}
              label={col.label}
              state={col.key}
              tickets={visible.filter((t) => t.state === col.key)}
              epics={epics}
              listHeight={LIST_HEIGHT}
              onOpen={(t) => setOpenTicketId(t.id)}
              onDragStart={handleDragStart}
              onDropState={handleDropState}
            />
          ))}
        </div>
      )}

      {showNew && (
        <NewTicketModal
          teamId={teamId}
          onClose={() => setShowNew(false)}
          onCreated={handleCreated}
        />
      )}
    </>
  );
}
