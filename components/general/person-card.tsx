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
    <dl className="grid gap-2.5 sm:grid-cols-2">
      {items.map(([label, value, Icon]) => (
        <div key={label} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-line px-3 py-2.5">
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-page text-muted" aria-hidden><Icon className="h-4 w-4" /></span>
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</dt>
            <dd className={value ? "truncate text-sm font-semibold leading-snug text-ink" : "text-sm text-muted"} title={value ?? undefined}>{value || "Not set"}</dd>
          </div>
        </div>
      ))}
    </dl>
  )
}

/** A numbered part of a form, with an icon and a line about it. */
export function Section({ n, icon: Icon, title, about, children }: { n: number; icon: React.ComponentType<{ className?: string }>; title: string; about: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line">
      <div className="flex items-center gap-3 border-b border-line bg-page/50 px-4 py-3">
        <span className="relative flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-white text-brand ring-1 ring-line" aria-hidden>
          <Icon className="h-4.5 w-4.5" />
          <span className="absolute -right-1.5 -top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white">{n}</span>
        </span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          <p className="text-xs text-muted">{about}</p>
        </div>
      </div>
      <div className="space-y-4 p-4">{children}</div>
    </section>
  )
}
