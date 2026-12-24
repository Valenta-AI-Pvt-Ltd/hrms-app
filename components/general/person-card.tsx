import { Building2, CalendarDays, Layers, UserRound } from "lucide-react"

/** What the forms show about the chosen person, so the right one is picked. */
export function PersonCard({ person }: { person: { department: string | null; manager: string | null; joined: string | null; line: string | null } }) {
  const items: [string, string | null, React.ComponentType<{ className?: string }>][] = [
    ["Department", person.department, Building2],
    ["Reporting to", person.manager, UserRound],
    ["Date of joining", person.joined, CalendarDays],
    ["Service line", person.line, Layers],
  ]
  return (
    <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {items.map(([label, value, Icon]) => (
        <div key={label} className="flex min-w-0 items-start gap-2.5 rounded-xl bg-page/60 px-3 py-2.5">
          <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</dt>
            <dd className={value ? "break-words text-sm font-semibold leading-snug text-ink" : "text-sm text-muted"} title={value ?? undefined}>{value || "Not set"}</dd>
          </div>
        </div>
      ))}
    </dl>
  )
}
