import { useState } from "react";

// Minimal windowed list: only the cards visible in the scroll viewport (plus a
// small overscan) are rendered to the DOM, keeping large columns smooth.
const OVERSCAN = 4;

export default function VirtualCardList({ items, rowHeight, height, renderItem }) {
  const [scrollTop, setScrollTop] = useState(0);

  const total = items.length;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
  const visibleCount = Math.ceil(height / rowHeight) + OVERSCAN * 2;
  const end = Math.min(total, start + visibleCount);
  const slice = items.slice(start, end);

  return (
    <div
      className="vlist"
      style={{ height, overflowY: "auto" }}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: total * rowHeight, position: "relative" }}>
        {slice.map((item, i) => (
          <div
            key={item.id}
            className="vcard-wrap"
            style={{
              position: "absolute",
              top: (start + i) * rowHeight,
              left: 0,
              right: 0,
              height: rowHeight,
            }}
          >
            {renderItem(item)}
          </div>
        ))}
      </div>
    </div>
  );
}
