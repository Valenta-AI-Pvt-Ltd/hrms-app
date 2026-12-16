import { getDisplay } from "@/lib/preferences"
import Link from "next/link"
import { CalendarClock, ChevronLeft, ChevronRight, Clock, FolderKanban, Plus } from "lucide-react"
import { cn } from "@/lib/utils"
import { DAY, type LoggedEntry, byProject, hhmm, isoOf, utc } from "./shared"

const soon = "Coming soon"

function Empty({ icon: Icon, title, text }: { icon: typeof FolderKanban; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-line bg-white px-6 py-16 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>
        <Icon className="h-6 w-6" />
      </span>
      <p className="mt-3 text-sm font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>
    </div>
  )
}

function SoonButton({ children }: { children: React.ReactNode }) {
  return (
    <button type="button" disabled title={soon} className="inline-flex h-10 cursor-not-allowed items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white opacity-60">
      {children}
    </button>
  )
}

// ---------------------------------------------------------------- Projects

export async function ProjectsView({ entries, todayIso, thisMonday }: { entries: LoggedEntry[]; todayIso: string; thisMonday: string }) {
  const show = await getDisplay()
  const WEEKS = 8
  const monday = utc(thisMonday).getTime()
  const weekIdx = (iso: string) => {
    const t = utc(iso).getTime()
    const start = t - ((utc(iso).getUTCDay() + 6) % 7) * DAY
    return Math.round((monday - start) / (7 * DAY)) // 0 = this week
  }
  const rows = byProject(entries).map((r) => {
    const weeks = new Array<number>(WEEKS).fill(0)
    for (const e of entries) {
      if (e.project !== r.project) continue
      const w = weekIdx(e.date)
      if (w >= 0 && w < WEEKS) weeks[WEEKS - 1 - w] += e.hours
    }
    return { ...r, weeks }
  })

  if (rows.length === 0) {
    return <Empty icon={FolderKanban} title="No projects yet" text="Projects appear here once you log hours in your timesheet." />
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">Each project you work on, with your hours over the last 8 weeks.</p>
        <SoonButton><Plus className="h-4 w-4" aria-hidden /> New project</SoonButton>
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => {
          const max = Math.max(1, ...r.weeks)
          const thisWeek = r.weeks[WEEKS - 1]
          return (
            <li key={r.project} className="flex flex-col rounded-xl border border-line bg-white p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-brand-tint text-sm font-semibold text-brand" aria-hidden>
                  {r.project.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-ink">{r.project}</p>
                  <p className="text-xs text-muted">Last logged {r.last === todayIso ? "today" : show.day(r.last, { day: "2-digit", month: "short" })}</p>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-xs text-muted">Total</dt>
                  <dd className="text-lg font-semibold text-ink tabular-nums">{hhmm(r.hours)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">This week</dt>
                  <dd className="text-lg font-semibold text-ink tabular-nums">{hhmm(thisWeek)}</dd>
                </div>
              </dl>
              <div className="mt-4 flex h-14 items-end gap-1.5" aria-label={`Hours per week: ${r.weeks.map(hhmm).join(", ")}`}>
                {r.weeks.map((h, i) => (
                  <span key={i} className="flex h-full flex-1 items-end overflow-hidden rounded bg-page">
                    <span className={cn("block w-full rounded", i === WEEKS - 1 ? "bg-brand" : "bg-brand-light")} style={{ height: `${(h / max) * 100}%` }} />
                  </span>
                ))}
              </div>
              <p className="mt-1.5 flex justify-between text-[11px] text-muted">
                <span>8 weeks ago</span>
                <span>This week</span>
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------- Schedule

const HOURS = Array.from({ length: 24 }, (_, h) => h)

export async function ScheduleView({
  weekStart,
  weekLabel,
  todayIdx,
  weekendIdx,
  entries,
  prevHref,
  nextHref,
}: {
  weekStart: string
  weekLabel: string
  todayIdx: number
  weekendIdx: number[]
  entries: LoggedEntry[]
  prevHref: string | null
  nextHref: string | null
}) {
  const show = await getDisplay()
  const start = utc(weekStart).getTime()
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = isoOf(start + i * DAY)
    return { i, date, hours: entries.filter((e) => e.date === date).reduce((a, e) => a + e.hours, 0) }
  })
  const nav = "flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white text-ink hover:bg-page"
  const navOff = "flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-page text-gray-300"

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          {prevHref ? <Link href={prevHref} className={nav} aria-label="Previous week"><ChevronLeft className="h-4 w-4" aria-hidden /></Link> : <span className={navOff} aria-hidden><ChevronLeft className="h-4 w-4" /></span>}
          <span className="min-w-[10.5rem] text-center text-sm font-semibold text-ink tabular-nums">{weekLabel.replace("Week of ", "")}</span>
          {nextHref ? <Link href={nextHref} className={nav} aria-label="Next week"><ChevronRight className="h-4 w-4" aria-hidden /></Link> : <span className={navOff} aria-hidden><ChevronRight className="h-4 w-4" /></span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-page p-1" role="group" aria-label="Range">
            <span title={soon} className="inline-flex h-8 cursor-not-allowed items-center px-3 text-sm font-medium text-gray-400">Day</span>
            <span className="inline-flex h-8 items-center rounded-md bg-white px-3 text-sm font-semibold text-ink shadow-sm">Week</span>
          </div>
          <span className="inline-flex h-10 items-center rounded-lg border border-line px-3 text-sm text-muted">
            <span className="mr-1 font-semibold text-ink">0</span> pending changes
          </span>
          <SoonButton><CalendarClock className="h-4 w-4" aria-hidden /> Publish</SoonButton>
        </div>
      </div>

      <section aria-label="Week schedule" className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="overflow-x-auto">
          <div className="min-w-[1080px]">
            <div className="grid grid-cols-[8.5rem_repeat(24,minmax(0,1fr))] border-b border-line bg-page/70">
              <div className="px-4 py-2.5 text-xs font-medium text-muted">Day</div>
              {HOURS.map((h) => (
                <div key={h} className="border-l border-line py-2.5 text-center text-[11px] font-medium text-muted tabular-nums">{String(h).padStart(2, "0")}</div>
              ))}
            </div>
            {days.map((d) => {
              const today = d.i === todayIdx
              const weekend = weekendIdx.includes(d.i)
              return (
                <div key={d.date} className={cn("grid grid-cols-[8.5rem_repeat(24,minmax(0,1fr))] border-b border-line last:border-b-0", weekend && "bg-gray-50", today && "bg-brand-tint/40")}>
                  <div className="px-4 py-3">
                    <p className={cn("text-xs font-medium", today ? "text-brand" : "text-muted")}>{show.day(d.date, { weekday: "short" })}</p>
                    <p className="mt-0.5">
                      <span className={cn("inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-sm font-semibold tabular-nums", today ? "bg-brand text-white" : "text-ink")}>
                        {Number(d.date.slice(8))}
                      </span>
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-muted tabular-nums">
                      <Clock className="h-3 w-3" aria-hidden /> {hhmm(d.hours)} hrs
                    </p>
                  </div>
                  {HOURS.map((h) => (
                    <div key={h} className="border-l border-line/70" aria-hidden />
                  ))}
                </div>
              )
            })}
          </div>
        </div>
        <p className="flex items-center gap-2 border-t border-line bg-page/60 px-4 py-3 text-xs text-muted sm:px-5">
          <CalendarClock className="h-4 w-4 text-brand" aria-hidden />
          Nothing scheduled this week. Planning jobs by the hour is coming soon; the hours on the left come from your timesheet.
        </p>
      </section>
    </div>
  )
}
