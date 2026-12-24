import type { RequestState } from "@/server/my-requests"

/** Word and colours for the state of a request. Approved is dark green, waiting amber, rejected red. */
export const STATE: Record<RequestState, { label: string; cls: string; dot: string }> = {
  waiting: { label: "Waiting", cls: "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200", dot: "bg-amber-400" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200", dot: "bg-emerald-600" },
  rejected: { label: "Rejected", cls: "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200", dot: "bg-red-500" },
  sent_back: { label: "Sent back", cls: "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200", dot: "bg-red-500" },
  withdrawn: { label: "Cancelled", cls: "bg-page text-muted ring-1 ring-inset ring-line", dot: "bg-ink/25" },
}
