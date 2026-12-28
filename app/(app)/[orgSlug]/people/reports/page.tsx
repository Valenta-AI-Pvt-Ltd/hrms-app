import { notFound } from "next/navigation"
import {
  Users, UserCheck, CalendarOff, Clock, MapPin, AlertTriangle, CheckCircle2, LogOut,
  CalendarDays, Timer, TrendingUp, GraduationCap, Activity, BarChart3, Building2, Home,
} from "lucide-react"
import { auth } from "@/lib/auth"
import { getTeamReport } from "@/server/employees-people"
import { Avatar } from "@/components/ui/avatar"
import { FilterBar } from "@/components/people/dashboard"
import { ExportButton } from "@/components/people/export-button"

const card = "flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white"

function CardHead({ icon: Icon, title, aside, tone = "bg-brand-tint text-brand" }: { icon: React.ComponentType<{ className?: string }>; title: string; aside?: React.ReactNode; tone?: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
      <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${tone}`} aria-hidden><Icon className="h-[18px] w-[18px]" /></span>
      <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{title}</h2>
      {aside}
    </div>
  )
}

const TONE = {
  brand: { tile: "bg-brand-tint text-brand", bar: "bg-brand" },
  green: { tile: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500" },
  violet: { tile: "bg-violet-50 text-violet-700", bar: "bg-violet-500" },
  amber: { tile: "bg-amber-50 text-amber-700", bar: "bg-amber-500" },
}

const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0)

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
    { label: "Members", value: r.total, sub: r.title, icon: Users, share: undefined as number | undefined, attention: false, tone: TONE.brand },
    { label: "In today", value: inToday, sub: `${a.wfh} from home`, icon: UserCheck, share: pct(inToday, r.total), attention: false, tone: TONE.green },
    { label: "On leave", value: a.leave, sub: "away today", icon: CalendarOff, share: pct(a.leave, r.total), attention: false, tone: TONE.violet },
    { label: "Yet to check in", value: a.pending, sub: a.pending ? "not checked in yet" : "everyone is in", icon: Clock, share: pct(a.pending, r.total), attention: a.pending > 0, tone: TONE.amber },
  ]

  const availability = [
    { label: "Work from office", value: a.office, color: "bg-emerald-500", stroke: "stroke-emerald-500", icon: Building2 },
    { label: "Work from home", value: a.wfh, color: "bg-sky-500", stroke: "stroke-sky-500", icon: Home },
    { label: "On leave", value: a.leave, color: "bg-violet-500", stroke: "stroke-violet-500", icon: CalendarOff },
    { label: "Yet to check in", value: a.pending, color: "bg-amber-500", stroke: "stroke-amber-500", icon: Clock },
  ]
  // Donut segments: each starts where the last one ended
  let start = 0
  const segments = availability.map((x) => {
    const len = (x.value / Math.max(1, availability.reduce((n, y) => n + y.value, 0))) * 100
    const seg = { ...x, len, start }
    start += len
    return seg
  })
  const locTotal = Math.max(1, r.locations.reduce((n, l) => n + l.count, 0))

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><BarChart3 className="h-6 w-6" /></span>
          <div className="min-w-0">
            <p className="text-[13px] text-muted">Employees</p>
            <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">Reports</h1>
            <p className="mt-1 text-sm text-muted">{r.title}, {r.total.toLocaleString("en-IN")} members</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <FilterBar departments={r.departments} locations={r.locationNames} />
          <ExportButton href={exportHref} />
        </div>
      </div>

      {/* Key figures */}
      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {figures.map(({ label, value, sub, icon: Icon, share, attention, tone }) => (
          <div key={label} className={`flex flex-col rounded-2xl border bg-white p-4 sm:p-5 ${attention ? "border-amber-200" : "border-line"}`}>
            <div className="flex items-center gap-2.5">
              <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${tone.tile}`} aria-hidden><Icon className="h-[18px] w-[18px]" /></span>
              <span className="min-w-0 text-sm font-medium leading-tight text-muted">{label}</span>
            </div>
            <span className="mt-3 block text-[28px] font-semibold leading-none tabular-nums text-ink">{value.toLocaleString("en-IN")}</span>
            <span className={`mt-1.5 block truncate text-xs ${attention ? "font-medium text-amber-800" : "text-muted"}`}>{sub}</span>
            {share !== undefined && (
              <span className="mt-auto flex items-center gap-2 pt-3">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-page" aria-hidden>
                  <span className={`block h-full rounded-full ${tone.bar}`} style={{ width: `${share}%` }} />
                </span>
                <span className="text-xs font-semibold tabular-nums text-ink">{share}%</span>
              </span>
            )}
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3 xl:items-stretch">
        {/* Availability */}
        <section className={card} aria-label="Team availability today">
          <CardHead icon={UserCheck} title="Team availability today" tone="bg-emerald-50 text-emerald-700" />
          <div className="flex flex-1 flex-col items-center gap-5 p-5 sm:flex-row xl:flex-col 3xl:flex-row">
            <div className="relative h-36 w-36 flex-shrink-0">
              <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90" role="img" aria-label={availability.map((x) => `${x.value} ${x.label.toLowerCase()}`).join(", ")}>
                <circle cx="18" cy="18" r="15.9" fill="none" strokeWidth="3.8" className="stroke-page" />
                {segments.filter((x) => x.len > 0).map((x) => (
                  <circle key={x.label} cx="18" cy="18" r="15.9" fill="none" strokeWidth="3.8" pathLength={100} strokeDasharray={`${Math.max(0, x.len - 0.8)} 100`} strokeDashoffset={-x.start} className={x.stroke} />
                ))}
              </svg>
              <span className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold tabular-nums text-ink">{r.total}</span>
                <span className="text-[11px] text-muted">people</span>
              </span>
            </div>
            <ul className="w-full min-w-0 flex-1 space-y-2">
              {availability.map(({ label, value, color, icon: Icon }) => (
                <li key={label} className="flex items-center gap-3 rounded-xl bg-page/60 px-3 py-2 text-sm">
                  <span className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${color}`} aria-hidden />
                  <Icon className="h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-ink">{label}</span>
                  <span className="text-xs tabular-nums text-muted">{pct(value, r.total)}%</span>
                  <span className="w-6 text-right font-semibold tabular-nums text-ink">{value}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Locations */}
        <section className={card} aria-label="Location diversity">
          <CardHead icon={MapPin} title="Location diversity" tone="bg-sky-50 text-sky-700" aside={<span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold text-muted">{r.locations.length} locations</span>} />
          {r.locations.length === 0 ? (
            <p className="m-5 rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">No location data.</p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-y-auto p-5 [scrollbar-width:thin]">
              {r.locations.map((l) => (
                <li key={l.name} className="flex items-center gap-3 rounded-xl border border-line p-3">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-page text-muted" aria-hidden><MapPin className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-medium text-ink">{l.name}</span>
                      <span className="whitespace-nowrap tabular-nums"><span className="font-semibold text-ink">{l.count}</span> <span className="text-xs text-muted">{pct(l.count, locTotal)}%</span></span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-page" aria-hidden>
                      <div className="h-full rounded-full bg-sky-500" style={{ width: `${pct(l.count, locTotal)}%` }} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Alerts */}
        <section className={`${card} lg:col-span-2 xl:col-span-1`} aria-label="Smart alerts">
          <CardHead
            icon={AlertTriangle}
            title="Smart alerts"
            tone="bg-amber-50 text-amber-700"
            aside={r.alerts.length > 0 ? <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">{r.alerts.length}</span> : undefined}
          />
          {r.alerts.length === 0 ? (
            <div className="m-5 flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-8 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><CheckCircle2 className="h-5 w-5" aria-hidden /></span>
              <p className="text-sm text-muted">No alerts today.</p>
            </div>
          ) : (
            <ul className="space-y-2 p-5">
              {r.alerts.map((al) => (
                <li key={al} className="flex items-start gap-3 rounded-xl bg-amber-50/60 p-3 text-sm text-ink ring-1 ring-inset ring-amber-100">
                  <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-white text-amber-600 ring-1 ring-inset ring-amber-200">
                    <AlertTriangle className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="pt-1.5 first-letter:uppercase">{al}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 xl:items-stretch">
        {/* Exits */}
        <section className={card} aria-label="Ex-employees, last 12 months">
          <CardHead icon={LogOut} title="Ex-employees, last 12 months" tone="bg-red-50 text-red-700" aside={r.exits.length > 0 ? <span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold text-muted">{r.exits.length}</span> : undefined} />
          {r.exits.length === 0 ? (
            <div className="m-5 flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line px-4 py-8 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-page text-muted"><LogOut className="h-5 w-5" aria-hidden /></span>
              <p className="text-sm text-muted">No one has left in the last 12 months.</p>
            </div>
          ) : (
            <ul className="space-y-2 p-5">
              {r.exits.map((e) => (
                <li key={e.name + e.date} className="flex items-center gap-3 rounded-xl border border-line p-3">
                  <Avatar name={e.name} image={e.image} className="h-10 w-10 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{e.name}</span>
                    <span className="block text-xs text-muted">{e.tenure}</span>
                  </span>
                  <span className="whitespace-nowrap rounded-full bg-page px-2.5 py-1 text-xs font-medium text-ink">Left {e.date}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Planned reports */}
        <section className={card} aria-label="More reports">
          <CardHead icon={TrendingUp} title="More reports" tone="bg-violet-50 text-violet-700" aside={<span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold text-muted">Coming soon</span>} />
          <ul className="grid grid-cols-1 gap-2.5 p-5 sm:grid-cols-2">
            {MORE_REPORTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3 rounded-xl border border-dashed border-line bg-page/40 p-3">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-white text-muted ring-1 ring-inset ring-line">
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
