import type { DayStatus } from "@/server/my-space"

/** Word and colours for someone's day. "Yet to check in" uses the brand blue. */
export const STATUS_TEXT: Record<DayStatus, { label: string; text: string; dot: string }> = {
  office: { label: "In the office", text: "text-emerald-700", dot: "bg-emerald-500" },
  wfh: { label: "Working from home", text: "text-teal-700", dot: "bg-teal-400" },
  leave: { label: "On leave", text: "text-amber-700", dot: "bg-amber-400" },
  pending: { label: "Yet to check in", text: "text-brand", dot: "bg-brand-light" },
  off: { label: "Day off", text: "text-muted", dot: "bg-gray-300" },
  done: { label: "Checked out", text: "text-muted", dot: "bg-gray-400" },
}
