// Canonical enum values (API) with human-readable UI labels.

export const TYPES = [
  { key: "bug", label: "Bug" },
  { key: "feature", label: "Feature" },
  { key: "fix", label: "Fix" },
];

export const STATES = [
  { key: "new", label: "New" },
  { key: "ready_for_implementation", label: "Ready for Implementation" },
  { key: "in_progress", label: "In Progress" },
  { key: "ready_for_acceptance", label: "Ready for Acceptance" },
  { key: "done", label: "Done" },
];

export const typeLabel = (key) =>
  (TYPES.find((t) => t.key === key) || {}).label || key;

export const stateLabel = (key) =>
  (STATES.find((s) => s.key === key) || {}).label || key;
