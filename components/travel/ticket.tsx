import type { TravelStatus } from "@/lib/travel"
import { cn } from "@/lib/utils"

/* What the request and expense cards share. */

// The colour down the left edge of a card
export const EDGE: Record<TravelStatus, string> = {
  DRAFT: "bg-gray-300", PENDING: "bg-amber-400", APPROVED: "bg-emerald-500", REJECTED: "bg-red-500", CANCELLED: "bg-gray-300", PAID: "bg-brand",
}

export const btn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-gray-300 bg-white px-3.5 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"

/** Days from the first to the last day of the trip, both counted. */
export const tripDays = (from: string, to: string) => {
  const n = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
  return Number.isFinite(n) && n > 0 ? n : null
}

export function Chip({ icon: Icon, cls, children }: { icon: React.ComponentType<{ className?: string }>; cls: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", cls)}>
      <Icon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
      <span className="truncate">{children}</span>
    </span>
  )
}
