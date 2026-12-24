// Colours for a person's status today, on the org chart. Shared by the page and the client cards.

// Status on the avatar and in pills: green = in, amber = on leave, blue = not checked in yet, grey = off
export const STATUS_DOT: Record<string, string> = {
  office: "bg-emerald-500",
  wfh: "bg-emerald-500",
  leave: "bg-amber-500",
  pending: "bg-brand-light",
  off: "bg-gray-300",
  exited: "bg-gray-300",
}
export const STATUS_PILL: Record<string, string> = {
  office: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  wfh: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  leave: "bg-amber-50 text-amber-800 ring-amber-200",
  pending: "bg-brand-tint text-brand ring-brand-light/60",
  off: "bg-page text-muted ring-line",
  exited: "bg-page text-muted ring-line",
}
