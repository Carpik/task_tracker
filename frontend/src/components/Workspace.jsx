import { useEffect, useState } from "react";
import { teams as teamsApi } from "../api.js";
import TeamsView from "./TeamsView.jsx";
import BoardView from "./BoardView.jsx";
import EpicsView from "./EpicsView.jsx";

export default function Workspace({ user, onLogout }) {
  const [teams, setTeams] = useState([]);
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [teamError, setTeamError] = useState(null);
  const [view, setView] = useState("board"); // 'board' | 'teams' | 'epics'
  const [menuOpen, setMenuOpen] = useState(false);

  function handleError(err, setter) {
    if (err.status === 401) {
      onLogout();
      return;
    }
    setter(err.message);
  }

  async function loadTeams(preferId) {
    try {
      const data = await teamsApi.list();
      setTeams(data);
      setSelectedTeamId((prev) => {
        const wanted = preferId ?? prev;
        if (wanted && data.some((t) => String(t.id) === String(wanted))) return wanted;
        return data.length ? data[0].id : null;
      });
    } catch (err) {
      handleError(err, setTeamError);
    } finally {
      setLoadingTeams(false);
    }
  }

  useEffect(() => {
    loadTeams();
  }, []);

  async function createTeam(name) {
    try {
      const team = await teamsApi.create(name);
      setTeamError(null);
      await loadTeams(team.id);
      return true;
    } catch (err) {
      handleError(err, setTeamError);
      return false;
    }
  }

  async function renameTeam(id, name) {
    try {
      await teamsApi.rename(id, name);
      setTeamError(null);
      await loadTeams(id);
      return true;
    } catch (err) {
      handleError(err, setTeamError);
      return false;
    }
  }

  async function deleteTeam(team) {
    try {
      await teamsApi.remove(team.id);
      setTeamError(null);
      await loadTeams();
    } catch (err) {
      handleError(err, setTeamError);
    }
  }

  const navButton = (key, label) => (
    <button
      className={view === key ? "active" : ""}
      onClick={() => setView(key)}
    >
      {label}
    </button>
  );

  return (
    <div className="app wide">
      <header className="app-header">
        <div className="brand-nav">
          <span className="wordmark">TICKET TRACKER</span>
          <nav className="view-nav">
            {navButton("board", "Board")}
            {navButton("teams", "Teams")}
            {navButton("epics", "Epics")}
          </nav>
        </div>
        <div className="user-menu">
          <button className="user-trigger" onClick={() => setMenuOpen((o) => !o)}>
            {user.email} <span className="caret">▾</span>
          </button>
          {menuOpen && (
            <div className="user-dropdown">
              <button className="link" onClick={onLogout}>
                Log out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="content">
        {loadingTeams ? (
          <div className="banner">Loading…</div>
        ) : view === "teams" ? (
          <TeamsView
            teams={teams}
            onCreate={createTeam}
            onRename={renameTeam}
            onDelete={deleteTeam}
            error={teamError}
          />
        ) : view === "board" ? (
          <BoardView
            teamId={selectedTeamId}
            teams={teams}
            onSelectTeam={setSelectedTeamId}
            currentUserEmail={user.email}
            onLogout={onLogout}
            onTicketsChanged={() => loadTeams(selectedTeamId)}
          />
        ) : (
          <EpicsView
            teamId={selectedTeamId}
            teams={teams}
            onSelectTeam={setSelectedTeamId}
            onLogout={onLogout}
          />
        )}
      </main>
    </div>
  );
}
