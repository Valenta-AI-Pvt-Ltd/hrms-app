import { notFound } from "next/navigation"
import {
  Users, UserCheck, CalendarOff, Clock, MapPin, AlertTriangle, CheckCircle2, LogOut,
  CalendarDays, Timer, TrendingUp, GraduationCap, Activity,
} from "lucide-react"
import { auth } from "@/lib/auth"
import { getTeamReport } from "@/server/employees-people"
import { FilterBar } from "@/components/people/dashboard"
import { ExportButton } from "@/components/people/export-button"

const card = "flex h-full flex-col rounded-xl border border-line bg-white"

function CardHead({ icon: Icon, title, aside }: { icon: React.ComponentType<{ className?: string }>; title: string; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 px-5 pt-4 pb-3">
      <Icon className="h-[18px] w-[18px] text-brand" aria-hidden />
      <h2 className="flex-1 text-[15px] font-semibold text-ink">{title}</h2>
      {aside}
    </div>
  )
}

const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0)
const initialsOf = (name: string) => name.split(" ").filter(Boolean).map((p) => p[0]).join("").slice(0, 2).toUpperCase()

// Planned reports, shown as tiles until they exist
const MORE_REPORTS = [
  { icon: CalendarDays, title: "Leave", text: "Balances, Bradford score, loss of pay" },
  { icon: Activity, title: "Attendance", text: "Check-ins and presence hours" },
  { icon: Timer, title: "Time", text: "Logs, scheduled vs worked" },
  { icon: TrendingUp, title: "Performance", text: "Goals, appraisal, nine-box" },
  { icon: GraduationCap, title: "Learning", text: "Learner and plan progress" },
]

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ department?: string; location?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const session = await auth()

  let r
  try {
    r = await getTeamReport(orgSlug, { userId: session?.user?.id, orgId: session?.user?.orgId }, sp)
  } catch {
    notFound()
  }

  const exportParams = new URLSearchParams({ orgSlug })
  if (sp.department) exportParams.set("department", sp.department)
  if (sp.location) exportParams.set("location", sp.location)
  const exportHref = `/api/export/reports?${exportParams.toString()}`

  const a = r.availability
  const inToday = a.office + a.wfh
  const figures = [
    { label: "Members", value: r.total, icon: Users, share: undefined as number | undefined, attention: false },
    { label: "In today", value: inToday, icon: UserCheck, share: pct(inToday, r.total), attention: false },
    { label: "On leave", value: a.leave, icon: CalendarOff, share: pct(a.leave, r.total), attention: false },
    { label: "Yet to check in", value: a.pending, icon: Clock, share: pct(a.pending, r.total), attention: a.pending > 0 },
  ]

  const availability = [
    { label: "Work from office", value: a.office, color: "bg-emerald-400" },
    { label: "Work from home", value: a.wfh, color: "bg-teal-200" },
    { label: "On leave", value: a.leave, color: "bg-amber-300" },
    { label: "Yet to check in", value: a.pending, color: "bg-green-700" },
  ]
  const availTotal = Math.max(1, availability.reduce((n, x) => n + x.value, 0))
  const maxLoc = Math.max(1, ...r.locations.map((l) => l.count))

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-ink leading-tight">Reports</h1>
          <p className="text-sm text-muted mt-1">
            {r.title}, {r.total.toLocaleString("en-IN")} members
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <FilterBar departments={r.departments} locations={r.locationNames} />
          <ExportButton href={exportHref} />
        </div>
      </div>

      {/* Figure strip */}
      <section aria-label="Key figures" className="grid grid-cols-2 xl:grid-cols-4 gap-px overflow-hidden rounded-xl border border-line bg-line">
        {figures.map(({ label, value, icon: Icon, share, attention }) => (
          <div key={label} className="relative flex flex-col bg-white px-5 py-4">
            <span
              className={`absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg ${attention ? "bg-brand text-white" : "bg-brand-tint text-brand"}`}
              aria-hidden
            >
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className={`block text-[28px] font-semibold leading-none tabular-nums ${attention ? "text-brand" : "text-ink"}`}>
              {value.toLocaleString("en-IN")}
            </span>
            <span className="mt-2 block text-sm text-muted">{label}</span>
            {share !== undefined && (
              <span className="mt-3 flex items-center gap-2">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-page" aria-hidden>
                  <span className={`block h-full rounded-full ${attention ? "bg-brand" : "bg-brand/60"}`} style={{ width: `${share}%` }} />
                </span>
                <span className="text-xs font-medium text-muted tabular-nums">{share}%</span>
              </span>
            )}
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 xl:items-stretch">
        {/* Availability */}
        <section className={card} aria-labelledby="avail-heading">
          <CardHead icon={UserCheck} title="Team availability today" />
          <div className="px-5 pb-5">
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-page" role="img" aria-label={availability.map((x) => `${x.value} ${x.label.toLowerCase()}`).join(", ")}>
              {availability.filter((x) => x.value > 0).map((x) => (
                <span key={x.label} className={`h-full ${x.color}`} style={{ width: `${(x.value / availTotal) * 100}%` }} />
              ))}
            </div>
            <ul className="mt-4 space-y-3">
              {availability.map((x) => (
                <li key={x.label} className="flex items-center gap-3 text-sm">
                  <span className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${x.color}`} aria-hidden />
                  <span className="flex-1 text-ink">{x.label}</span>
                  <span className="text-xs text-muted tabular-nums">{pct(x.value, availTotal)}%</span>
                  <span className="w-10 text-right font-semibold text-ink tabular-nums">{x.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Locations */}
        <section className={card} aria-labelledby="loc-heading">
          <CardHead icon={MapPin} title="Location diversity" aside={<span className="text-xs text-muted">{r.locations.length} locations</span>} />
          {r.locations.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted">No location data.</p>
          ) : (
            <ul className="max-h-72 xl:max-h-64 space-y-2.5 overflow-y-auto px-5 pb-5 pr-4 [scrollbar-width:thin]">
              {r.locations.map((l) => (
                <li key={l.name}>
                  <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate text-ink">{l.name}</span>
                    <span className="font-semibold text-ink tabular-nums">{l.count}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                    <div className="h-full rounded-full bg-brand" style={{ width: `${(l.count / maxLoc) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Alerts */}
        <section className={card} aria-labelledby="alerts-heading">
          <CardHead
            icon={AlertTriangle}
            title="Smart alerts"
            aside={r.alerts.length > 0 ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">{r.alerts.length}</span> : undefined}
          />
          {r.alerts.length === 0 ? (
            <div className="flex items-center gap-3 px-5 pb-5">
              <CheckCircle2 className="h-6 w-6 text-emerald-500" aria-hidden />
              <p className="text-sm text-muted">No alerts today.</p>
            </div>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {r.alerts.map((al) => (
                <li key={al} className="flex items-start gap-3 px-5 py-3 text-sm text-ink">
                  <span className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-600">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  <span className="first-letter:uppercase">{al}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 xl:items-stretch">
        {/* Exits */}
        <section className={card} aria-labelledby="exits-heading">
          <CardHead icon={LogOut} title="Ex-employees, last 12 months" />
          {r.exits.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted">No one has left in the last 12 months.</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {r.exits.map((e) => (
                <li key={e.name + e.date} className="flex items-center gap-3 px-5 py-3">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-page text-xs font-semibold text-ink">
                    {initialsOf(e.name)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{e.name}</span>
                  <span className="text-right text-xs text-muted">
                    <span className="block">Left {e.date}</span>
                    <span className="block">{e.tenure}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Planned reports */}
        <section className={card} aria-labelledby="more-heading">
          <CardHead icon={TrendingUp} title="More reports" aside={<span className="rounded-full bg-page px-2 py-0.5 text-xs font-medium text-muted">Coming soon</span>} />
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 px-5 pb-5">
            {MORE_REPORTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3 rounded-lg border border-dashed border-line p-3">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-page text-muted">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{title}</span>
                  <span className="block text-xs text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
