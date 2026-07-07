import { useState } from "react";
import TicketCard from "./TicketCard.jsx";
import VirtualCardList from "./VirtualCardList.jsx";

// Fixed row height (card + gap) so the column can virtualize its cards.
const ROW_HEIGHT = 132;

// A droppable state column. Cards are dragged between columns to change state;
// the card list is virtualized so very large columns stay responsive.
export default function TaskColumn({
  label,
  state,
  tickets,
  epics = [],
  listHeight = 480,
  onOpen,
  onDragStart,
  onDropState,
}) {
  const [over, setOver] = useState(false);

  // Only reserve as much viewport as the content needs (up to listHeight).
  const bodyHeight = Math.min(listHeight, Math.max(ROW_HEIGHT, tickets.length * ROW_HEIGHT));

  return (
    <section
      className={`column${over ? " drag-over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDropState(e, state);
      }}
    >
      <h2 className="column-title">
        {label} <span className="count">{tickets.length}</span>
      </h2>
      {tickets.length === 0 ? (
        <p className="empty">—</p>
      ) : (
        <VirtualCardList
          items={tickets}
          rowHeight={ROW_HEIGHT}
          height={bodyHeight}
          renderItem={(ticket) => (
            <TicketCard
              ticket={ticket}
              epics={epics}
              onOpen={onOpen}
              onDragStart={onDragStart}
            />
          )}
        />
      )}
    </section>
  );
}
