import { cn } from "@/lib/utils"

const TONES = {
  brand: "bg-brand-tint text-brand",
  amber: "bg-amber-50 text-amber-700",
  green: "bg-emerald-50 text-emerald-700",
  red: "bg-red-50 text-red-700",
  violet: "bg-violet-50 text-violet-700",
}

export type TravelFigure = { label: string; value: string | number; note: string; icon: React.ComponentType<{ className?: string }>; tone: keyof typeof TONES; alert?: boolean }

/** The four counts at the top of a Travel page, each with its icon. */
export function TravelFigures({ items }: { items: TravelFigure[] }) {
  return (
    <dl aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(({ label, value, note, icon: Icon, tone, alert }) => (
        <div key={label} className={cn("rounded-2xl border bg-white p-4", alert ? "border-amber-200" : "border-line")}>
          <dt className="flex items-center gap-2.5 text-sm text-muted">
            <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl", TONES[tone])} aria-hidden><Icon className="h-4.5 w-4.5" /></span>
            <span className="min-w-0 leading-tight">{label}</span>
          </dt>
          <dd className="mt-3">
            <span className="block text-2xl font-semibold tabular-nums text-ink">{value}</span>
            <span className={cn("mt-0.5 block truncate text-xs", alert ? "font-medium text-amber-800" : "text-muted")}>{note}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}
