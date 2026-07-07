import { typeLabel } from "../constants.js";

function relativeTime(ts) {
  if (!ts) return "";
  const seconds = (Date.now() - new Date(ts).getTime()) / 1000;
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 2592000) return `${Math.floor(seconds / 86400)}d ago`;
  return new Date(ts).toLocaleDateString();
}

export default function TicketCard({ ticket, epics = [], onOpen, onDragStart }) {
  const epic = epics.find((e) => String(e.id) === String(ticket.epic_id));

  return (
    <div
      className="card ticket-card"
      draggable
      onDragStart={(e) => onDragStart(e, ticket)}
      onClick={() => onOpen(ticket)}
      title="Open ticket"
    >
      <span className="badge badge-type">{typeLabel(ticket.type)}</span>
      <div className="card-title">{ticket.title}</div>
      <div className="card-foot">
        <span className="card-epic-line">{epic ? `Epic: ${epic.title}` : ""}</span>
        <span className="card-time">{relativeTime(ticket.updated_at)}</span>
      </div>
    </div>
  );
}
