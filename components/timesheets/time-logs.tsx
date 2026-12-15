"use client"

import { useDisplay } from "@/components/display-provider"
import { useMemo, useState } from "react"
import Link from "next/link"
import { CalendarDays, ChevronLeft, ArrowRight, ChevronRight, Clock, List, Play, Plus, Square, Trash2, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { hms, useNow } from "@/components/attendance/attendance-time"
import { type LoggedEntry, PROJECT_TONES, byProject, hhmm, utc } from "./shared"

type Log = { id: number; project: string; item: string; billable: boolean; start: number; end: number | null }

type Props = {
  todayIso: string
  initialView: "list" | "calendar"
  entries: LoggedEntry[]
  weekendDays: number[] // 0 = Sunday
  monthIso: string // "2026-12"
  prevMonthHref: string | null
  nextMonthHref: string | null
  timesheetHref: string
}

const field =
  "h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"

export function TimeLogs(p: Props) {
  const show = useDisplay()
  const now = useNow(1000)
  const [view, setView] = useState(p.initialView)
  const [logs, setLogs] = useState<Log[]>([])
  const [project, setProject] = useState("")
  const [item, setItem] = useState("")
  const [billable, setBillable] = useState(true)
  const [manual, setManual] = useState(false)
  const [manualHours, setManualHours] = useState("")
  const [error, setError] = useState("")

  const projects = useMemo(() => byProject(p.entries).map((x) => x.project), [p.entries])
  const running = logs.find((l) => l.end === null)
  const lengthOf = (l: Log) => ((l.end ?? now?.getTime() ?? l.start) - l.start) / 3600000
  const total = logs.reduce((a, l) => a + lengthOf(l), 0)
  const billableTotal = logs.filter((l) => l.billable).reduce((a, l) => a + lengthOf(l), 0)

  function add(start: number, end: number | null) {
    if (!project.trim()) {
      setError("Pick or type a project first.")
      return false
    }
    setError("")
    setLogs((ls) => [{ id: Date.now(), project: project.trim(), item: item.trim(), billable, start, end }, ...ls])
    return true
  }
  function startTimer() {
    add(Date.now(), null)
  }
  function stop() {
    setLogs((ls) => ls.map((l) => (l.end === null ? { ...l, end: Date.now() } : l)))
  }
  function resume(l: Log) {
    stop()
    setLogs((ls) => [{ ...l, id: Date.now(), start: Date.now(), end: null }, ...ls])
  }
  function addManual() {
    const h = Number(manualHours)
    if (!Number.isFinite(h) || h <= 0 || h > 24) {
      setError("Enter hours between 0.25 and 24.")
      return
    }
    const end = Date.now()
    if (add(end - h * 3600000, end)) {
      setManual(false)
      setManualHours("")
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {view === "list" ? (
          <p className="text-sm font-semibold text-ink">
            Today <span className="font-normal text-muted">· {show.day(p.todayIso, { weekday: "long", day: "2-digit", month: "short", year: "numeric" })}</span>
          </p>
        ) : (
          <div className="flex items-center gap-2">
            <NavLink href={p.prevMonthHref} label="Previous month"><ChevronLeft className="h-4 w-4" /></NavLink>
            <span className="min-w-[8.5rem] text-center text-sm font-semibold text-ink">{show.day(p.monthIso + "-01", { month: "long", year: "numeric" })}</span>
            <NavLink href={p.nextMonthHref} label="Next month"><ChevronRight className="h-4 w-4" /></NavLink>
          </div>
        )}
        <div className="inline-flex self-start rounded-lg bg-page p-1 sm:self-auto" role="tablist" aria-label="View">
          {([["list", "List", List], ["calendar", "Calendar", CalendarDays]] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm", view === id ? "bg-white font-semibold text-ink shadow-sm" : "font-medium text-muted hover:text-ink")}
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      </div>

      {view === "list" ? (
        <>
          {/* Log form */}
          <section aria-label="Log time" className="rounded-xl border border-line bg-white p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_10rem_auto] xl:items-end">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">Project</span>
                <input list="ts-projects" value={project} onChange={(e) => setProject(e.target.value)} maxLength={80} placeholder="Choose or type a project" className={field} disabled={!!running} />
                <datalist id="ts-projects">{projects.map((x) => <option key={x} value={x} />)}</datalist>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">What are you working on?</span>
                <input value={item} onChange={(e) => setItem(e.target.value)} maxLength={120} placeholder="e.g. HRMS UI work" className={field} disabled={!!running} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">Type</span>
                <select value={billable ? "b" : "n"} onChange={(e) => setBillable(e.target.value === "b")} className={field} disabled={!!running}>
                  <option value="b">Billable</option>
                  <option value="n">Non-billable</option>
                </select>
              </label>

              <div className="flex flex-wrap items-center gap-2 md:col-span-2 xl:col-span-1">
                {running ? (
                  <div className="flex h-10 items-center gap-3 rounded-lg bg-ink pl-3.5 pr-1 text-white">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-red-400" aria-hidden />
                    <span className="min-w-[4.75rem] text-[15px] font-semibold tabular-nums" suppressHydrationWarning>
                      {now ? hms(now.getTime() - running.start) : "00:00:00"}
                    </span>
                    <button type="button" onClick={stop} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-red-500 px-3 text-sm font-semibold hover:bg-red-600">
                      <Square className="h-3.5 w-3.5 fill-current" aria-hidden /> Stop
                    </button>
                  </div>
                ) : manual ? (
                  <>
                    <input
                      type="number"
                      min={0.25}
                      max={24}
                      step={0.25}
                      value={manualHours}
                      onChange={(e) => setManualHours(e.target.value)}
                      placeholder="Hours"
                      aria-label="Hours"
                      autoFocus
                      className={cn(field, "w-24 text-center")}
                    />
                    <button type="button" onClick={addManual} className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">Add</button>
                    <button type="button" onClick={() => setManual(false)} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-page" aria-label="Cancel">
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={startTimer} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">
                      <Play className="h-4 w-4 fill-current" aria-hidden /> Start timer
                    </button>
                    <button type="button" onClick={() => setManual(true)} className="inline-flex h-10 items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page">
                      <Plus className="h-4 w-4" aria-hidden /> Add time
                    </button>
                  </>
                )}
              </div>
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
          </section>

          {/* Today's logs */}
          <section aria-labelledby="logs-heading" className="overflow-hidden rounded-xl border border-line bg-white">
            <div className="flex items-center justify-between border-b border-line bg-page/60 px-4 py-3 sm:px-5">
              <h2 id="logs-heading" className="text-sm font-semibold text-ink">{show.day(p.todayIso, { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}</h2>
              <span className="text-sm font-semibold text-emerald-700 tabular-nums">{hhmm(total)}</span>
            </div>
            {logs.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-14 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>
                  <Clock className="h-6 w-6" />
                </span>
                <p className="mt-3 text-sm font-semibold text-ink">No time logged today</p>
                <p className="mt-1 max-w-sm text-sm text-muted">Pick a project, then start the timer or add the time you spent.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs font-medium text-muted">
                      <th scope="col" className="px-5 py-2.5 font-medium">Project</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Work item</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Type</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">From – to</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Hours</th>
                      <th scope="col" className="w-28 px-5 py-2.5"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {logs.map((l) => {
                      const live = l.end === null
                      return (
                        <tr key={l.id} className={cn(live ? "bg-emerald-50/50" : "hover:bg-page/60")}>
                          <td className="px-5 py-3 font-medium text-ink">{l.project}</td>
                          <td className="px-3 py-3 text-ink">{l.item || <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-3">
                            <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", l.billable ? "bg-emerald-50 text-emerald-700" : "bg-page text-muted")}>
                              {l.billable ? "Billable" : "Non-billable"}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-muted tabular-nums" suppressHydrationWarning>
                            {show.time(new Date(l.start))} – {live ? <span className="font-medium text-emerald-700">now</span> : show.time(new Date(l.end!))}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-ink tabular-nums" suppressHydrationWarning>
                            {live && now ? hms(now.getTime() - l.start) : hhmm(lengthOf(l))}
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {live ? (
                                <button type="button" onClick={stop} className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600 hover:bg-red-100" aria-label="Stop timer">
                                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                                </button>
                              ) : (
                                <button type="button" onClick={() => resume(l)} className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 hover:bg-emerald-100" aria-label={`Start again: ${l.project}`}>
                                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
                                </button>
                              )}
                              <button type="button" onClick={() => setLogs((ls) => ls.filter((x) => x.id !== l.id))} className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete log">
                                <Trash2 className="h-4 w-4" aria-hidden />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <Totals
            items={[
              { label: "Total", value: total, bar: "bg-brand" },
              { label: "Billable", value: billableTotal, bar: "bg-emerald-500" },
              { label: "Non-billable", value: total - billableTotal, bar: "bg-gray-300" },
            ]}
            href={p.timesheetHref}
            action="Add to this week's timesheet"
          />
          <p className="text-xs text-muted">Preview: time logs stay on this screen until the feature launches. Add your hours to the weekly timesheet to save them.</p>
        </>
      ) : (
        <MonthCalendar {...p} running={running ?? null} />
      )}
    </div>
  )
}

function NavLink({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  return href ? (
    <Link href={href} aria-label={label} className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white text-ink hover:bg-page">{children}</Link>
  ) : (
    <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-page text-gray-300">{children}</span>
  )
}

function Totals({ items, href, action }: { items: { label: string; value: number; bar: string }[]; href: string; action: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        {items.map(({ label, value, bar }) => (
          <div key={label} className="flex gap-2.5">
            <span className={cn("w-[3px] rounded-full", bar)} aria-hidden />
            <div>
              <dd className="text-[15px] font-semibold text-ink tabular-nums">{hhmm(value)} hrs</dd>
              <dt className="text-xs text-muted">{label}</dt>
            </div>
          </div>
        ))}
      </dl>
      <Link href={href} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-4 text-sm font-semibold text-ink hover:border-brand hover:text-brand">
        {action} <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </div>
  )
}

function MonthCalendar(p: Props & { running: Log | null }) {
  const show = useDisplay()
  const now = useNow(1000)
  const [open, setOpen] = useState<string | null>(null)

  const tones = useMemo(() => {
    const m = new Map<string, string>()
    byProject(p.entries).forEach((x, i) => m.set(x.project, PROJECT_TONES[i % PROJECT_TONES.length]))
    return m
  }, [p.entries])

  const first = utc(p.monthIso + "-01")
  const monthLen = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const inMonth = p.entries.filter((e) => e.date.startsWith(p.monthIso))
  const perDay = new Map<string, { project: string; hours: number }[]>()
  for (const e of inMonth) {
    const list = perDay.get(e.date) ?? []
    const hit = list.find((x) => x.project === e.project)
    if (hit) hit.hours += e.hours
    else list.push({ project: e.project, hours: e.hours })
    perDay.set(e.date, list)
  }

  const lead = (first.getUTCDay() + 6) % 7
  const cells: (string | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: monthLen }, (_, i) => `${p.monthIso}-${String(i + 1).padStart(2, "0")}`),
  ]
  while (cells.length % 7) cells.push(null)
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
  const dayTotal = (d: string | null) => (d ? (perDay.get(d) ?? []).reduce((a, x) => a + x.hours, 0) : 0)

  const total = inMonth.reduce((a, e) => a + e.hours, 0)
  const submitted = inMonth.filter((e) => e.submitted).reduce((a, e) => a + e.hours, 0)

  return (
    <>
      <section aria-label="Month" className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="grid grid-cols-7 gap-px bg-line lg:grid-cols-[repeat(7,minmax(0,1fr))_6.5rem]">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
            <div key={w} className="bg-page px-2 py-2.5 text-xs font-medium text-muted sm:px-3">{w}</div>
          ))}
          <div className="hidden bg-page px-3 py-2.5 text-right text-xs font-medium text-muted lg:block">Week total</div>

          {weeks.map((week, w) => (
            <WeekRow key={w}>
              {week.map((d, i) => {
                if (!d) return <div key={`x${w}${i}`} className="bg-page/50" aria-hidden />
                const items = (perDay.get(d) ?? []).sort((a, b) => b.hours - a.hours)
                const isToday = d === p.todayIso
                const weekend = p.weekendDays.includes(utc(d).getUTCDay())
                const timer = isToday && p.running
                const shown = items.slice(0, timer ? 1 : 2)
                const more = items.length - shown.length
                return (
                  <div key={d} className={cn("relative flex min-h-[4.5rem] flex-col gap-1 p-1.5 sm:min-h-[7.5rem] sm:p-2", weekend ? "bg-gray-50" : "bg-white")}>
                    <span className={cn("inline-flex h-6 min-w-6 items-center justify-center self-start rounded-full px-1 text-xs font-semibold tabular-nums sm:text-sm", isToday ? "bg-brand text-white" : d > p.todayIso ? "text-gray-400" : "text-ink")}>
                      {Number(d.slice(8))}
                    </span>
                    {/* phone: total only */}
                    {dayTotal(d) > 0 && <span className="mt-auto text-center text-[11px] font-semibold text-brand tabular-nums sm:hidden">{hhmm(dayTotal(d))}</span>}
                    <div className="hidden space-y-1 sm:block">
                      {timer && (
                        <div className="flex items-center justify-between gap-1 rounded-md border-l-[3px] border-red-400 bg-red-50 px-2 py-1 text-xs text-red-900">
                          <span className="truncate font-medium">{p.running!.project}</span>
                          <span className="tabular-nums" suppressHydrationWarning>{now ? hms(now.getTime() - p.running!.start) : ""}</span>
                        </div>
                      )}
                      {shown.map((x) => (
                        <div key={x.project} className={cn("flex items-center justify-between gap-1 rounded-md border-l-[3px] px-2 py-1 text-xs", tones.get(x.project))}>
                          <span className="truncate font-medium">{x.project}</span>
                          <span className="tabular-nums">{hhmm(x.hours)}</span>
                        </div>
                      ))}
                      {more > 0 && (
                        <button type="button" onClick={() => setOpen(d)} className="w-full rounded px-1 text-right text-xs font-medium text-brand hover:underline">
                          {more} more
                        </button>
                      )}
                    </div>

                    {open === d && (
                      <div role="dialog" aria-label={show.day(d, { weekday: "long", day: "numeric", month: "long" })} className="absolute left-1/2 top-2 z-20 w-64 -translate-x-1/2 rounded-xl border border-line bg-white p-3 shadow-xl">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-xs text-muted">{show.day(d, { weekday: "long" })}</p>
                            <p className="text-lg font-semibold leading-tight text-ink">{show.day(d, { day: "numeric", month: "short" })}</p>
                          </div>
                          <button type="button" onClick={() => setOpen(null)} className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-page" aria-label="Close">
                            <X className="h-4 w-4" aria-hidden />
                          </button>
                        </div>
                        <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                          {items.map((x) => (
                            <li key={x.project} className={cn("flex items-center justify-between gap-2 rounded-md border-l-[3px] px-2 py-1.5 text-xs", tones.get(x.project))}>
                              <span className="truncate font-medium">{x.project}</span>
                              <span className="tabular-nums">{hhmm(x.hours)}</span>
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 flex justify-between border-t border-line pt-2 text-xs">
                          <span className="text-muted">Day total</span>
                          <span className="font-semibold text-ink tabular-nums">{hhmm(dayTotal(d))}</span>
                        </p>
                      </div>
                    )}
                  </div>
                )
              })}
              <div className="hidden bg-white px-3 py-2.5 text-right lg:block">
                <span className="text-sm font-semibold text-ink tabular-nums">{hhmm(week.reduce((a, d) => a + dayTotal(d), 0))}</span>
                <span className="block text-[11px] text-muted">hrs</span>
              </div>
            </WeekRow>
          ))}
        </div>
      </section>

      <Totals
        items={[
          { label: "Total this month", value: total, bar: "bg-brand" },
          { label: "Submitted", value: submitted, bar: "bg-emerald-500" },
          { label: "Not submitted", value: total - submitted, bar: "bg-amber-400" },
        ]}
        href={p.timesheetHref}
        action="Open timesheet"
      />
    </>
  )
}

/** Keeps a week's cells in the parent grid. */
function WeekRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
