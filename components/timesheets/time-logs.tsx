"use client"

import { useDisplay } from "@/components/display-provider"
import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Briefcase, CalendarDays, ChevronLeft, ChevronRight, ArrowRight, Clock, CircleDollarSign, Coffee, List, ListChecks, Play, Plus, Square, Timer, Trash2, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { hms, useNow } from "@/components/attendance/attendance-time"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { addTimeLogs, deleteTimeLog, startTimeLog, stopTimeLog } from "@/server/actions/time-logs"
import type { TimeLogData, TimeLogRow } from "@/server/time-logs"
import { ProjectNoteLine } from "./project-note"
import { ProjectPicker } from "./project-picker"
import { DAY, PROJECT_TONES, byProject, hhmm, isoOf, utc } from "./shared"

type Props = {
  orgSlug: string
  data: TimeLogData
  initialView: "list" | "calendar"
  base: string // this page's address with its tab, for example "/demo?tab=logs"
  timesheetHref: string
}

const field =
  "h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink transition placeholder:text-ink/40 focus:border-brand-light focus:outline-none focus:ring-4 focus:ring-brand-light/25 disabled:bg-page disabled:text-ink/50"

/** Sessions of the same work on one day (same project, client, work item and type), shown as one row. */
type LogGroup = {
  key: string
  head: TimeLogRow // the latest session: what is shown and what "start again" repeats
  ids: string[]
  sessions: number
  doneMinutes: number // finished and typed-in time
  live: TimeLogRow | null // the running session, if any
  firstStart: string | null
  lastEnd: number | null // ms, of the finished sessions
}

function groupLogs(logs: TimeLogRow[]): LogGroup[] {
  const map = new Map<string, LogGroup>()
  for (const l of logs) {
    const key = [l.client, l.project, l.sharedWith.join("+"), l.task, l.billable].join("|")
    const g = map.get(key) ?? { key, head: l, ids: [], sessions: 0, doneMinutes: 0, live: null, firstStart: null, lastEnd: null }
    g.ids.push(l.id)
    g.sessions++
    if (l.minutes === null) g.live = l
    else g.doneMinutes += l.minutes
    if (l.startedAt) {
      if (!g.firstStart || l.startedAt < g.firstStart) g.firstStart = l.startedAt
      if (l.minutes !== null) {
        const end = Date.parse(l.startedAt) + l.minutes * 60000
        if (!g.lastEnd || end > g.lastEnd) g.lastEnd = end
      }
      if (!g.head.startedAt || l.startedAt > g.head.startedAt) g.head = l
    }
    map.set(key, g)
  }
  // newest work first, the running one on top
  return [...map.values()].sort((a, b) => Number(!!b.live) - Number(!!a.live) || (b.head.startedAt ?? "").localeCompare(a.head.startedAt ?? ""))
}

/** The person's own time: a timer, typed hours, a day list and a month. */
export function TimeLogs(p: Props) {
  const { orgSlug, data } = p
  const { logs, running, day, today } = data
  const show = useDisplay()
  const router = useRouter()
  const now = useNow(1000)
  const [view, setView] = useState(p.initialView)
  const [chosen, setChosen] = useState<string[]>([])
  const [item, setItem] = useState("")
  const [billable, setBillable] = useState(true)
  const [manual, setManual] = useState(false)
  const [manualHours, setManualHours] = useState<Record<string, string>>({})
  const { pending, message, run } = useRun()

  const lengthOf = (l: TimeLogRow) => (l.minutes !== null ? l.minutes / 60 : now && l.startedAt ? Math.max(0, now.getTime() - Date.parse(l.startedAt)) / 3600000 : 0)
  const total = logs.reduce((a, l) => a + lengthOf(l), 0)
  const groups = useMemo(() => groupLogs(logs), [logs])
  // the timer continues the same work: it shows the earlier sessions plus this one
  const runningBefore = groups.find((g) => g.live)?.doneMinutes ?? 0
  const groupHours = (g: LogGroup) => g.doneMinutes / 60 + (g.live ? lengthOf(g.live) : 0)
  const removeGroup = (g: LogGroup) =>
    run(async () => {
      for (const id of g.ids) {
        const r = await deleteTimeLog(orgSlug, id)
        if (!r.ok) return r
      }
      return { ok: true, message: "Deleted" }
    })
  const billableTotal = logs.filter((l) => l.billable).reduce((a, l) => a + lengthOf(l), 0)

  const many = chosen.length > 1
  const startTimer = () =>
    run(() => startTimeLog(orgSlug, { project: chosen[0] ?? "", task: item, billable }, chosen.slice(1)), () => {
      setChosen([])
      if (day !== today) router.push(p.base, { scroll: false })
    })
  const stop = () => run(() => stopTimeLog(orgSlug))
  const resume = (l: TimeLogRow) => run(() => startTimeLog(orgSlug, { client: l.client, project: l.project, task: l.task, billable: l.billable }), () => day !== today && router.push(p.base, { scroll: false }))
  const addManual = () =>
    run(() => addTimeLogs(orgSlug, day, chosen.map((x) => ({ project: x, hours: Number(manualHours[x] ?? "") })), { task: item, billable }), () => {
      setManual(false)
      setManualHours({})
      setItem("")
      setChosen([])
    })
  const dayHref = (n: number) => {
    const d = isoOf(utc(day).getTime() + n * DAY)
    return d > today || d < data.firstDay ? null : d === today ? p.base : `${p.base}&day=${d}`
  }
  const monthHref = (n: number) => {
    const m = utc(data.month + "-01")
    const at = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + n, 1)).toISOString().slice(0, 7)
    return at > today.slice(0, 7) || at < data.firstDay.slice(0, 7) ? null : `${p.base}&month=${at}`
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {view === "list" ? (
          <div className="inline-flex items-center gap-1 self-start rounded-xl border border-brand-light/40 bg-white p-1">
            <NavLink href={dayHref(-1)} label="Previous day"><ChevronLeft className="h-4 w-4" /></NavLink>
            <span className="inline-flex min-w-[10rem] items-center justify-center gap-2 px-2 text-sm font-semibold text-ink">
              <CalendarDays className="h-4 w-4 text-brand" aria-hidden />
              {day === today ? <>Today <span className="font-normal text-muted">· {show.day(day, { day: "numeric", month: "short" })}</span></> : show.day(day, { weekday: "short", day: "numeric", month: "short" })}
            </span>
            <NavLink href={dayHref(1)} label="Next day"><ChevronRight className="h-4 w-4" /></NavLink>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1 self-start rounded-xl border border-brand-light/40 bg-white p-1">
            <NavLink href={monthHref(-1)} label="Previous month"><ChevronLeft className="h-4 w-4" /></NavLink>
            <span className="inline-flex min-w-[10rem] items-center justify-center gap-2 px-2 text-sm font-semibold text-ink">
              <CalendarDays className="h-4 w-4 text-brand" aria-hidden />
              {show.day(data.month + "-01", { month: "long", year: "numeric" })}
            </span>
            <NavLink href={monthHref(1)} label="Next month"><ChevronRight className="h-4 w-4" /></NavLink>
          </div>
        )}
        <div className="inline-flex self-start rounded-xl bg-page p-1 sm:self-auto" role="tablist" aria-label="View">
          {([["list", "List", List], ["calendar", "Calendar", CalendarDays]] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm transition", view === id ? "bg-white font-semibold text-ink shadow-[0_1px_3px_rgba(10,39,53,0.12)]" : "font-medium text-ink/55 hover:text-ink")}
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      </div>

      {view === "list" ? (
        <>
          {/* Log form */}
          <section aria-labelledby="log-time-heading" className="@container relative z-20 rounded-2xl border border-brand-light/40 bg-white p-4 motion-safe:animate-rise sm:p-5">
            <div className="mb-4 flex items-center gap-3">
              <span className={cn("flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl", running ? "bg-ink text-white" : "border border-brand-light text-brand")} aria-hidden>
                <Timer className={cn("h-5 w-5", running && "motion-safe:animate-pulse")} />
              </span>
              <div>
                <h2 id="log-time-heading" className="text-[15px] font-semibold text-ink">{running ? "Timer running" : "Log time"}</h2>
                <p className="text-sm text-muted">{running ? [running.project, ...running.sharedWith].join(" + ") + (running.task ? ` · ${running.task}` : "") : "Start a timer, or add the hours you spent"}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 @lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_12rem] @lg:items-end">
              <div className="block">
                <span id="log-projects" className="mb-1.5 block text-xs font-semibold text-ink/70">Project or job <span className="font-normal text-muted">(one or more)</span><RequiredMark /></span>
                <ProjectPicker
                  choices={data.projects}
                  waiting={data.waiting}
                  chosen={chosen}
                  onChange={setChosen}
                  disabled={!!running}
                  ask={{ orgSlug, canAdd: data.canAddProjects, approver: data.approver }}
                />
              </div>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-ink/70">Work item <span className="font-normal text-muted">(optional)</span></span>
                <input value={item} onChange={(e) => setItem(e.target.value)} maxLength={120} placeholder="e.g. HRMS UI work" className={field} disabled={!!running} />
              </label>
              <div className="block">
                <span id="log-type" className="mb-1.5 block text-xs font-semibold text-ink/70">Type</span>
                <div role="radiogroup" aria-labelledby="log-type" className="grid h-11 grid-cols-2 gap-1 rounded-xl bg-page p-1">
                  {([[true, "Billable"], [false, "Non-billable"]] as const).map(([b, label]) => (
                    <button
                      key={label}
                      type="button"
                      role="radio"
                      aria-checked={billable === b}
                      disabled={!!running}
                      onClick={() => setBillable(b)}
                      className={cn(
                        "rounded-lg text-xs font-semibold transition disabled:opacity-60",
                        billable === b ? "bg-white text-ink shadow-[0_1px_3px_rgba(10,39,53,0.12)]" : "text-ink/55 hover:text-ink"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer: help and messages on the left, the actions on the right */}
            <div className="mt-4 flex flex-col-reverse gap-3 border-t border-line pt-4 @2xl:flex-row @2xl:items-center @2xl:justify-between">
              <div className="min-w-0 space-y-1 text-xs text-muted">
                {!running && (
                  <p>
                    {many ? "A timer on several projects is split evenly between them when you stop it. " : ""}
                    Project missing? Ask for it at the bottom of the list{data.approver && !data.canAddProjects ? <> (<strong className="font-semibold text-ink">{data.approver}</strong> approves)</> : ""} · <Link href={p.base.replace("tab=logs", "tab=projects")} className="font-semibold text-brand hover:underline">All projects</Link>
                  </p>
                )}
                {running && running.sharedWith.length > 0 && <p>The time is split evenly between the projects when you stop it.</p>}
                {message && <RunMessage message={message} />}
              </div>
              <div className="flex w-full flex-shrink-0 flex-wrap items-center gap-2 [&>button]:flex-1 [&>button]:justify-center @2xl:w-auto @2xl:justify-end @2xl:[&>button]:flex-none">
                {running ? (
                  <div className="flex h-12 items-center gap-3 rounded-2xl bg-gradient-to-r from-ink to-[#173b52] pl-4 pr-1.5 text-white shadow-[0_8px_20px_rgba(10,39,53,0.18)]">
                    <span className="relative flex h-2.5 w-2.5" aria-hidden>
                      <span className="absolute inline-flex h-full w-full rounded-full bg-brand-light opacity-75 motion-safe:animate-ping" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-light" />
                    </span>
                    <span className="min-w-[5.25rem] text-lg font-bold tabular-nums tracking-wide" suppressHydrationWarning>
                      {now ? hms(runningBefore * 60000 + now.getTime() - Date.parse(running.startedAt)) : "00:00:00"}
                    </span>
                    {/* Stop: a round icon button with a soft ripple */}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={stop}
                      aria-label="Stop timer"
                      title="Stop timer"
                      className="group relative flex h-9 w-9 items-center justify-center rounded-full bg-[#e5484d] text-white transition hover:scale-105 hover:bg-[#d13c41] active:scale-90 disabled:opacity-60"
                    >
                      <span className="absolute inset-0 rounded-full bg-[#e5484d]/50 motion-safe:animate-ping [animation-duration:1.8s]" aria-hidden />
                      <Square className="relative h-3.5 w-3.5 fill-current" aria-hidden />
                    </button>
                  </div>
                ) : manual ? (
                  <>
                    {(chosen.length ? chosen : [""]).map((x, i) => (
                      <input
                        key={x || "none"}
                        type="number"
                        min={0.25}
                        max={24}
                        step={0.25}
                        value={manualHours[x] ?? ""}
                        onChange={(e) => setManualHours({ ...manualHours, [x]: e.target.value })}
                        placeholder={many ? `Hours: ${x}` : "Hours"}
                        aria-label={many ? `Hours on ${x}` : "Hours"}
                        title={many ? x : undefined}
                        autoFocus={i === 0}
                        className={cn(field, many ? "w-32 text-center" : "w-24 text-center")}
                      />
                    ))}
                    <button type="button" disabled={pending} onClick={addManual} className="h-11 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-ink">Add</button>
                    <button type="button" onClick={() => setManual(false)} className="flex h-11 w-11 items-center justify-center rounded-xl text-muted hover:bg-page" aria-label="Cancel">
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => setManual(true)} className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink transition hover:border-brand-light hover:text-brand">
                      <Plus className="h-4 w-4" aria-hidden /> Add time
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={startTimer}
                      title={many ? "The time is split evenly between the projects when you stop it" : undefined}
                      className="group inline-flex h-11 items-center gap-2.5 rounded-xl bg-brand pl-1.5 pr-5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(58,90,140,0.25)] transition hover:bg-ink active:scale-[0.97] disabled:opacity-50"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 transition group-hover:bg-white/20" aria-hidden>
                        <Play className="h-3.5 w-3.5 translate-x-px fill-current" />
                      </span>
                      Start timer
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Today's logs */}
          <section aria-labelledby="logs-heading" className="overflow-hidden rounded-2xl border border-brand-light/40 bg-white motion-safe:animate-rise" style={{ animationDelay: "80ms" }}>
            <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-brand-light text-brand" aria-hidden>
                  <ListChecks className="h-5 w-5" />
                </span>
                <div>
                  <h2 id="logs-heading" className="text-[15px] font-semibold text-ink">Time logs</h2>
                  <p className="text-sm text-muted">{show.day(day)} · {groups.length} {groups.length === 1 ? "entry" : "entries"}</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-3 py-1.5 text-sm font-bold text-brand tabular-nums" suppressHydrationWarning>
                <Clock className="h-4 w-4" aria-hidden /> {hhmm(total)}
              </span>
            </div>
            {logs.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-14 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>
                  <Clock className="h-6 w-6" />
                </span>
                <p className="mt-3 text-sm font-semibold text-ink">No time logged {day === today ? "today" : "on this day"}</p>
                <p className="mt-1 max-w-sm text-sm text-muted">Pick a project, then start the timer or add the time you spent.</p>
              </div>
            ) : (
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[620px] text-sm">
                  <thead>
                    <tr className="border-y border-line bg-page/70 text-left text-[11px] font-semibold uppercase tracking-wider text-muted">
                      <th scope="col" className="px-5 py-2.5 font-medium">Project</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Work item</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">Type</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">From – to</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Hours</th>
                      <th scope="col" className="w-24 px-3 py-2.5"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {groups.map((g) => {
                      const l = g.head
                      const live = !!g.live
                      const endText = live ? null : g.lastEnd ? show.time(new Date(g.lastEnd)) : null
                      return (
                        <tr key={g.key} className={cn("transition-colors", live ? "bg-brand-tint/40" : "hover:bg-brand-tint/20")}>
                          <td className="px-5 py-3">
                            <div className="flex items-start gap-3">
                              <span className={cn("relative mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg", live ? "bg-ink text-white" : "bg-brand-tint text-brand")} aria-hidden>
                                <Briefcase className="h-4 w-4" />
                                {live && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-light motion-safe:animate-pulse" />}
                              </span>
                              <div className="min-w-0 font-semibold text-ink">
                                {[l.project, ...l.sharedWith].join(" + ")}
                                {l.client && <span className="block text-xs font-normal text-muted">{l.client}</span>}
                                <ProjectNoteLine note={l.projectNote} />
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-ink">{l.task || <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-3">
                            <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", l.billable ? "bg-brand-tint text-brand" : "bg-page text-muted")}>
                              {l.billable ? <CircleDollarSign className="h-3.5 w-3.5" aria-hidden /> : <Coffee className="h-3.5 w-3.5" aria-hidden />}
                              {l.billable ? "Billable" : "Non-billable"}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-muted tabular-nums" suppressHydrationWarning>
                            {!g.firstStart ? "Typed in" : <>{show.time(g.firstStart)} – {live ? <span className="font-semibold text-brand">now</span> : endText}</>}
                            {g.sessions > 1 && <span className="block text-[11px] text-ink/50">{g.sessions} sessions</span>}
                          </td>
                          <td className={cn("px-3 py-3 text-right font-semibold tabular-nums", live ? "text-brand" : "text-ink")} suppressHydrationWarning>
                            {live && now && g.live?.startedAt ? hms(g.doneMinutes * 60000 + (now.getTime() - Date.parse(g.live.startedAt))) : hhmm(groupHours(g))}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {live ? (
                                <button type="button" disabled={pending} onClick={stop} className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e5484d] text-white transition hover:scale-105 hover:bg-[#d13c41] active:scale-90" aria-label="Stop timer" title="Stop timer">
                                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                                </button>
                              ) : (
                                <button type="button" disabled={pending} onClick={() => resume(l)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-tint text-brand transition hover:bg-brand hover:text-white active:scale-90 disabled:opacity-40" aria-label={`Continue: ${l.project}`} title="Continue this work">
                                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
                                </button>
                              )}
                              {!data.locked && <button type="button" disabled={pending} onClick={() => removeGroup(g)} className="flex h-8 w-8 items-center justify-center rounded-lg text-ink/35 transition hover:bg-red-50 hover:text-red-600" aria-label={`Delete log: ${l.project}`} title={g.sessions > 1 ? `Delete all ${g.sessions} sessions` : "Delete"}>
                                <Trash2 className="h-4 w-4" aria-hidden />
                              </button>}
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
              { label: "Total", value: total, bar: "bg-ink" },
              { label: "Billable", value: billableTotal, bar: "bg-brand" },
              { label: "Non-billable", value: total - billableTotal, bar: "bg-brand-light" },
            ]}
            action={
              <Link href={`${p.timesheetHref}?day=${day}`} className={totalsBtn}>
                Open the timesheet of this day <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            }
          />
          <p className="text-xs text-muted">
            {data.locked ? "This day was sent for approval and can no longer be changed." : "Your time logs are in the timesheet of their day. Check it there and submit it for approval."}
          </p>
        </>
      ) : (
        <MonthCalendar {...p} />
      )}
    </div>
  )
}

function NavLink({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  return href ? (
    <Link href={href} aria-label={label} className="flex h-9 w-9 items-center justify-center rounded-lg text-ink transition hover:bg-brand-tint hover:text-brand">{children}</Link>
  ) : (
    <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-lg text-ink/20">{children}</span>
  )
}

const totalsBtn = "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:bg-ink disabled:opacity-60"

function Totals({ items, action }: { items: { label: string; value: number; bar: string }[]; action: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-brand-light/40 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <dl className="grid flex-1 grid-cols-3 gap-2 sm:max-w-xl">
        {items.map(({ label, value, bar }) => (
          <div key={label} className="flex items-center gap-2.5 rounded-xl bg-page px-3 py-2.5">
            <span className={cn("h-8 w-1 flex-shrink-0 rounded-full", bar)} aria-hidden />
            <div className="min-w-0">
              <dd className="text-base font-bold text-ink tabular-nums" suppressHydrationWarning>{hhmm(value)}</dd>
              <dt className="truncate text-xs text-muted">{label}</dt>
            </div>
          </div>
        ))}
      </dl>
      {action}
    </div>
  )
}

function MonthCalendar({ data, timesheetHref }: Props) {
  const { running, month: monthIso, today: todayIso, monthLogs: entries } = data
  const show = useDisplay()
  const now = useNow(1000)
  const [open, setOpen] = useState<string | null>(null)

  const tones = useMemo(() => {
    const m = new Map<string, string>()
    byProject(entries).forEach((x, i) => m.set(x.project, PROJECT_TONES[i % PROJECT_TONES.length]))
    return m
  }, [entries])

  const first = utc(monthIso + "-01")
  const monthLen = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const inMonth = entries.filter((e) => e.date.startsWith(monthIso))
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
    ...Array.from({ length: monthLen }, (_, i) => `${monthIso}-${String(i + 1).padStart(2, "0")}`),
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
                const isToday = d === todayIso
                const weekend = data.weekend.includes(utc(d).getUTCDay())
                const timer = isToday && running
                const shown = items.slice(0, timer ? 1 : 2)
                const more = items.length - shown.length
                return (
                  <div key={d} className={cn("relative flex min-h-[4.5rem] flex-col gap-1 p-1.5 sm:min-h-[7.5rem] sm:p-2", weekend ? "bg-gray-50" : "bg-white")}>
                    <span className={cn("inline-flex h-6 min-w-6 items-center justify-center self-start rounded-full px-1 text-xs font-semibold tabular-nums sm:text-sm", isToday ? "bg-brand text-white" : d > todayIso ? "text-gray-400" : "text-ink")}>
                      {Number(d.slice(8))}
                    </span>
                    {/* phone: total only */}
                    {dayTotal(d) > 0 && <span className="mt-auto text-center text-[11px] font-semibold text-brand tabular-nums sm:hidden">{hhmm(dayTotal(d))}</span>}
                    <div className="hidden space-y-1 sm:block">
                      {timer && (
                        <div className="flex items-center justify-between gap-1 rounded-md border-l-[3px] border-red-400 bg-red-50 px-2 py-1 text-xs text-red-900">
                          <span className="truncate font-medium">{running!.project}</span>
                          <span className="tabular-nums" suppressHydrationWarning>{now ? hms(now.getTime() - Date.parse(running!.startedAt)) : ""}</span>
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
          { label: "In a sent timesheet week", value: submitted, bar: "bg-emerald-500" },
          { label: "Not sent yet", value: total - submitted, bar: "bg-amber-400" },
        ]}
        action={<Link href={timesheetHref} className={totalsBtn}>Open timesheet <ArrowRight className="h-4 w-4" aria-hidden /></Link>}
      />
    </>
  )
}

/** Keeps a week's cells in the parent grid. */
function WeekRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
