import { cn } from "@/lib/utils"

/** A small round number next to a menu item. Nothing is shown for zero. */
export function CountBadge({ count, label, light = false }: { count: number; label: string; light?: boolean }) {
  if (!count) return null
  return (
    <span className={cn("flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums", light ? "bg-white text-ink" : "bg-brand text-white")}>
      {count}
      <span className="sr-only"> {label}</span>
    </span>
  )
}
