"use client"

import type { Display } from "@/lib/display"
import { useDisplay } from "@/components/display-provider"
import { useTransition } from "react"
import { usePathname, useRouter } from "next/navigation"
import { CalendarDays, ChartGantt, ChevronLeft, ChevronRight, Table2 } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  type AttendanceDay,
  type Shift,
  LiveTimer,
  clock,
  hhmm,
  minutesOf,
  useNow,
  workedMinutes,
} from "./attendance-time"

export type AttendanceView = "timeline" | "table" | "calendar"

const DAY = 86400000

const VIEW_TABS: { id: AttendanceView; label: string; icon: typeof Table2 }[] = [
  { id: "timeline", label: "Timeline", icon: ChartGantt },
  { id: "table", label: "Table", icon: Table2 },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
]

type Status = { word: string; dot: string; chip: string; text: string }

/** How a day reads everywhere: word, dot colour, calendar chip colour. */
function statusOf(d: AttendanceDay): Status {
  const s = (word: string, dot: string, chip: string, text = "text-ink"): Status => ({ word, dot, chip, text })
  switch (d.kind) {
    case "present":
      return s("Present", "bg-emerald-500", "border-emerald-500 bg-emerald-50 text-emerald-900")
    case "wfh":
      return s("Work from home", "bg-teal-400", "border-teal-400 bg-teal-50 text-teal-900")
    case "leave":
      return s("On leave", "bg-amber-400", "border-amber-400 bg-amber-50 text-amber-900")
    case "missed":
      return s("Absent", "bg-red-500", "border-red-500 bg-red-50 text-red-800")
    case "holiday":
      return s(d.label ?? "Holiday", "bg-sky-400", "border-sky-400 bg-sky-50 text-sky-900")
    case "weekend":
      return s("Weekend", "bg-gray-300", "border-gray-300 bg-gray-50 text-gray-600", "text-muted")
    case "today":
      return s("Yet to check in", "bg-green-700", "border-green-700 bg-green-50 text-green-900")
    default: // future
      if (d.off === "weekend") return s("Weekend", "bg-gray-300", "border-gray-300 bg-gray-50 text-gray-600", "text-muted")
      if (d.off === "holiday") return s(d.label ?? "Holiday", "bg-sky-400", "border-sky-400 bg-sky-50 text-sky-900")
      if (d.off === "leave") return s("Leave planned", "bg-amber-400", "border-amber-400 bg-amber-50 text-amber-900")
      return s("Upcoming", "bg-gray-200", "border-gray-200 bg-white text-gray-400", "text-gray-400")
  }
}

const utc = (iso: string) => new Date(iso + "T00:00:00Z")
const isoOf = (d: Date) => d.toISOString().slice(0, 10)

function periodLabel(show: Display, view: AttendanceView, period: AttendanceDay[]) {
  const first = period[0]?.date
  const last = period[period.length - 1]?.date
  if (!first || !last) return ""
  if (view === "calendar") return show.day(first, { month: "long", year: "numeric" })
  return show.range(first, last)
}

function shiftAt(view: AttendanceView, at: string, step: number) {
  const d = utc(at)
  if (view === "calendar") return isoOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + step, 1)))
  return isoOf(new Date(d.getTime() + step * 7 * DAY))
}

/** "+00:41" / "−00:12" against the shift length */
function Difference({ worked, shift }: { worked: number | null; shift: Shift }) {
  if (worked == null) return <span className="text-gray-300">—</span>
  const diff = worked - (shift.end - shift.start)
  if (Math.abs(diff) < 1) return <span className="text-muted tabular-nums">00:00</span>
  return (
    <span className={cn("font-medium tabular-nums", diff > 0 ? "text-emerald-700" : "text-amber-700")}>
      {diff > 0 ? "+" : "−"}
      {hhmm(diff)}
    </span>
  )
}

// ---------------------------------------------------------------- Timeline

const COLS = "grid grid-cols-[4.75rem_6.5rem_minmax(0,1fr)_7rem_6rem]"

function TimelineView({ days, shift, todayIso }: { days: AttendanceDay[]; shift: Shift; todayIso: string }) {
  const show = useDisplay()
  const now = useNow(30000)
  const from = Math.floor((shift.start - 60) / 60) * 60
  const to = Math.ceil((shift.end + 60) / 60) * 60
  const span = to - from
  const pos = (min: number) => Math.min(100, Math.max(0, ((min - from) / span) * 100))
  const nowMin = now ? minutesOf(now, show.companyTimeZone) : null
  const showNow = days.some((d) => d.date === todayIso) && nowMin !== null && nowMin >= from && nowMin <= to
  const step = span > 12 * 60 ? 120 : 60
  const ticks: number[] = []
  for (let m = from; m <= to; m += step) ticks.push(m)

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[760px]">
        <ul>
          {days.map((d) => {
            const isToday = d.date === todayIso
            const st = statusOf(d)
            const inMin = d.checkIn ? minutesOf(d.checkIn, show.companyTimeZone) : null
            const live = isToday && !!d.checkIn && !d.checkOut
            const outMin = d.checkOut ? minutesOf(d.checkOut, show.companyTimeZone) : live && nowMin !== null ? nowMin : null
            const worked = workedMinutes(d, now)
            const offDay = !d.checkIn && (d.off || d.kind === "weekend" || d.kind === "holiday" || d.kind === "leave")
            const home = d.kind === "wfh"
            return (
              <li key={d.date} className={cn(COLS, "items-stretch border-b border-line last:border-b-0", isToday && "bg-brand-tint/50")}>
                {/* Day */}
                <div className="py-3.5 pl-4">
                  <p className={cn("text-sm font-semibold", isToday ? "text-brand" : "text-ink")}>
                    {isToday ? "Today" : show.day(d.date, { weekday: "short" })}
                  </p>
                  <p className="text-xs text-muted tabular-nums">{show.day(d.date, { day: "2-digit", month: "short" })}</p>
                </div>

                {/* Check in */}
                <div className="py-3.5 pr-2">
                  {d.checkIn ? (
                    <>
                      <p className={cn("text-xs font-medium", home ? "text-teal-700" : "text-emerald-700")}>{home ? "From home" : "Office"}</p>
                      <p className="text-sm font-semibold text-ink tabular-nums" suppressHydrationWarning>{show.time(d.checkIn)}</p>
                    </>
                  ) : d.kind === "missed" || d.kind === "today" ? (
                    <>
                      <p className={cn("text-xs font-medium", d.kind === "missed" ? "text-red-600" : "text-green-700")}>{st.word}</p>
                      <p className="text-sm text-gray-300">—</p>
                    </>
                  ) : null}
                </div>

                {/* Track */}
                <div className="relative min-h-[3.5rem]">
                  {showNow && (
                    <span className="pointer-events-none absolute inset-y-0 z-10 w-px bg-brand/70" style={{ left: `${pos(nowMin!)}%` }} aria-hidden />
                  )}
                  {offDay ? (
                    <>
                      <span
                        className={cn(
                          "absolute inset-x-[4%] top-1/2 -translate-y-1/2 border-t-2 border-dashed",
                          d.off === "holiday" || d.kind === "holiday" ? "border-sky-200" : d.off === "leave" || d.kind === "leave" ? "border-amber-200" : "border-gray-200"
                        )}
                        aria-hidden
                      />
                      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-medium text-ink shadow-sm">
                        <span className={cn("h-1.5 w-1.5 rounded-full", st.dot)} aria-hidden /> {st.word}
                      </span>
                    </>
                  ) : (
                    <>
                      {/* shift band with its two ends */}
                      <span
                        className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gray-100"
                        style={{ left: `${pos(shift.start)}%`, width: `${pos(shift.end) - pos(shift.start)}%` }}
                        aria-hidden
                      />
                      {[shift.start, shift.end].map((m) => (
                        <span key={m} className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-gray-300" style={{ left: `${pos(m)}%` }} aria-hidden />
                      ))}
                      {inMin !== null && outMin !== null && (
                        <>
                          <span
                            className={cn("absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full", home ? "bg-teal-400" : "bg-emerald-500")}
                            style={{ left: `${pos(inMin)}%`, width: `${Math.max(0.8, pos(outMin) - pos(inMin))}%` }}
                            title={`${clock(inMin)} to ${d.checkOut ? clock(outMin) : "now"}`}
                          />
                          <span
                            className={cn("absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-white", home ? "border-teal-400" : "border-emerald-500")}
                            style={{ left: `${pos(inMin)}%` }}
                            aria-hidden
                          />
                          <span
                            className={cn(
                              "absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full",
                              live ? "bg-emerald-500 ring-4 ring-emerald-500/20 animate-pulse" : cn("border-2 bg-white", home ? "border-teal-400" : "border-emerald-500")
                            )}
                            style={{ left: `${pos(outMin)}%` }}
                            aria-hidden
                          />
                        </>
                      )}
                    </>
                  )}
                </div>

                {/* Check out */}
                <div className="py-3.5 pl-4">
                  {d.checkOut ? (
                    <>
                      <p className="text-xs text-muted">Checked out</p>
                      <p className="text-sm font-semibold text-ink tabular-nums" suppressHydrationWarning>{show.time(d.checkOut)}</p>
                    </>
                  ) : live ? (
                    <>
                      <p className="text-xs font-medium text-emerald-700">Working</p>
                      <p className="text-sm font-semibold text-ink tabular-nums"><LiveTimer since={d.checkIn!} /></p>
                    </>
                  ) : null}
                </div>

                {/* Hours */}
                <div className="py-3.5 pr-4 text-right">
                  <p className="text-sm font-semibold text-ink tabular-nums">{worked != null ? hhmm(worked) : "00:00"}</p>
                  <p className="text-xs">{d.checkOut ? <Difference worked={worked} shift={shift} /> : <span className="text-muted">Hrs worked</span>}</p>
                </div>
              </li>
            )
          })}
        </ul>

        {/* Time scale */}
        <div className={cn(COLS, "border-t border-line bg-page/60")} aria-hidden>
          <div />
          <div />
          <div className="relative h-8">
            {ticks.map((m) => (
              <span key={m} className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: `${pos(m)}%` }}>
                <span className="h-1.5 w-px bg-gray-300" />
                <span className="mt-1 whitespace-nowrap text-[11px] text-muted tabular-nums">{clock(m)}</span>
              </span>
            ))}
          </div>
          <div />
          <div />
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Table

function TableView({ days, shift, todayIso }: { days: AttendanceDay[]; shift: Shift; todayIso: string }) {
  const show = useDisplay()
  const now = useNow(30000)
  const shiftLen = hhmm(shift.end - shift.start)
  const th = "px-4 py-3 text-left text-xs font-medium text-muted whitespace-nowrap"
  const td = "px-4 py-3.5 whitespace-nowrap"
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[880px] text-sm">
        <thead className="bg-page/70">
          <tr>
            <th scope="col" className={th}>Date</th>
            <th scope="col" className={th}>Check in</th>
            <th scope="col" className={th}>Check out</th>
            <th scope="col" className={cn(th, "text-right")}>Hours worked</th>
            <th scope="col" className={cn(th, "text-right")}>Shift hours</th>
            <th scope="col" className={cn(th, "text-right")}>Difference</th>
            <th scope="col" className={th}>Worked from</th>
            <th scope="col" className={th}>Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {days.map((d) => {
            const isToday = d.date === todayIso
            const st = statusOf(d)
            const live = isToday && !!d.checkIn && !d.checkOut
            const worked = workedMinutes(d, now)
            const workday = !d.off && d.kind !== "weekend" && d.kind !== "holiday"
            return (
              <tr key={d.date} className={cn("hover:bg-page/60", isToday && "bg-brand-tint/50 hover:bg-brand-tint/60", d.kind === "future" && "text-gray-400")}>
                <td className={td}>
                  <span className={cn("font-medium", isToday ? "text-brand" : d.kind === "future" ? "" : "text-ink")}>
                    {show.day(d.date, { weekday: "short" })}, {show.day(d.date, { day: "2-digit", month: "short", year: "numeric" })}
                  </span>
                  {isToday && <span className="ml-2 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white">Today</span>}
                </td>
                <td className={cn(td, "tabular-nums")} suppressHydrationWarning>{d.checkIn ? show.time(d.checkIn) : <span className="text-gray-300">—</span>}</td>
                <td className={cn(td, "tabular-nums")} suppressHydrationWarning>
                  {d.checkOut ? show.time(d.checkOut) : live ? <span className="font-medium text-emerald-700">Working</span> : <span className="text-gray-300">—</span>}
                </td>
                <td className={cn(td, "text-right font-semibold tabular-nums", d.kind !== "future" && "text-ink")}>
                  {live ? <LiveTimer since={d.checkIn!} /> : worked != null ? hhmm(worked) : <span className="font-normal text-gray-300">—</span>}
                </td>
                <td className={cn(td, "text-right tabular-nums text-muted")}>{workday ? shiftLen : <span className="text-gray-300">—</span>}</td>
                <td className={cn(td, "text-right")}>{d.checkOut ? <Difference worked={worked} shift={shift} /> : <span className="text-gray-300">—</span>}</td>
                <td className={td}>{d.checkIn ? (d.kind === "wfh" ? "Home" : "Office") : <span className="text-gray-300">—</span>}</td>
                <td className={td}>
                  <span className={cn("inline-flex items-center gap-2", st.text)}>
                    <span className={cn("h-2 w-2 rounded-full", st.dot)} aria-hidden /> {st.word}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- Calendar

function CalendarView({ days, todayIso }: { days: AttendanceDay[]; todayIso: string }) {
  const show = useDisplay()
  const now = useNow(30000)
  const lead = days.length ? (utc(days[0].date).getUTCDay() + 6) % 7 : 0
  const cells: (AttendanceDay | null)[] = [...Array<null>(lead).fill(null), ...days]
  while (cells.length % 7) cells.push(null)

  return (
    <div className="p-3 sm:p-4">
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-line bg-line">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
          <div key={w} className="bg-page px-2 py-2 text-xs font-medium text-muted sm:px-3">{w}</div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div key={`x${i}`} className="bg-page/50" aria-hidden />
          const isToday = d.date === todayIso
          const st = statusOf(d)
          const rest = d.kind === "weekend" || d.off === "weekend"
          const live = isToday && !!d.checkIn && !d.checkOut
          const worked = workedMinutes(d, now)
          const showChip = d.kind !== "future" || (d.off && d.off !== "weekend")
          return (
            <div
              key={d.date}
              title={`${show.day(d.date, { weekday: "long", day: "numeric", month: "long" })}: ${st.word}`}
              className={cn("flex min-h-[4.25rem] flex-col p-1.5 sm:min-h-[6.75rem] sm:p-2.5", rest ? "bg-gray-50" : "bg-white")}
            >
              <span
                className={cn(
                  "inline-flex h-6 min-w-6 items-center justify-center self-start rounded-full px-1 text-xs font-semibold tabular-nums sm:text-sm",
                  isToday ? "bg-brand text-white" : d.kind === "future" ? "text-gray-400" : "text-ink"
                )}
              >
                {d.num}
              </span>
              {showChip && !(rest && !d.checkIn) && (
                <>
                  {/* phone: a dot; larger screens: a chip with the hours */}
                  <span className={cn("mx-auto mt-auto mb-1 h-2 w-2 rounded-full sm:hidden", st.dot)} aria-hidden />
                  <span className={cn("mt-2 hidden rounded-md border-l-[3px] px-2 py-1.5 text-xs sm:block", st.chip)}>
                    <span className="block truncate font-semibold">{live ? "Working now" : st.word}</span>
                    {d.checkIn && (
                      <span className="block tabular-nums opacity-80">
                        {live ? <LiveTimer since={d.checkIn} /> : worked != null ? `${hhmm(worked)} hrs` : ""}
                        {!live && d.kind === "wfh" ? " · Home" : ""}
                      </span>
                    )}
                  </span>
                </>
              )}
              {rest && !d.checkIn && <span className="mt-auto hidden text-[11px] text-gray-400 sm:block">Weekend</span>}
              <span className="sr-only">{st.word}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Shell

export function AttendanceViews({
  view,
  at,
  period,
  shift,
  todayIso,
}: {
  view: AttendanceView
  at: string
  period: AttendanceDay[]
  shift: Shift
  todayIso: string
}) {
  const show = useDisplay()
  const router = useRouter()
  const pathname = usePathname()
  const [pending, start] = useTransition()
  const now = useNow(60000)

  const go = (v: AttendanceView, a: string) =>
    start(() => router.push(`${pathname}?view=${v}&at=${a}`, { scroll: false }))

  const hasToday = period.some((d) => d.date === todayIso)
  const past = period.filter((d) => d.kind !== "future")
  const count = (k: string) => past.filter((d) => d.kind === k).length
  const totalMin = past.reduce((sum, d) => sum + (workedMinutes(d, now) ?? 0), 0)

  const summary = [
    { label: "Present", value: `${count("present")} days`, bar: "bg-emerald-500" },
    { label: "Work from home", value: `${count("wfh")} days`, bar: "bg-teal-400" },
    { label: "On leave", value: `${count("leave")} days`, bar: "bg-amber-400" },
    { label: "Absent", value: `${count("missed")} days`, bar: "bg-red-500" },
    { label: "Holidays", value: `${period.filter((d) => d.kind === "holiday" || d.off === "holiday").length} days`, bar: "bg-sky-400" },
    { label: "Weekends", value: `${period.filter((d) => d.kind === "weekend" || d.off === "weekend").length} days`, bar: "bg-gray-300" },
    { label: "Hours worked", value: `${hhmm(totalMin)} hrs`, bar: "bg-brand" },
  ]

  return (
    <section aria-labelledby="records-heading" className="overflow-hidden rounded-xl border border-line bg-white">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="records-heading" className="text-[15px] font-semibold text-ink">My attendance</h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => go(view, shiftAt(view, at, -1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink hover:bg-page"
              aria-label={view === "calendar" ? "Previous month" : "Previous week"}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => go(view, shiftAt(view, at, 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink hover:bg-page"
              aria-label={view === "calendar" ? "Next month" : "Next week"}
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
            <span className="ml-2 text-sm font-semibold text-ink tabular-nums">{periodLabel(show, view, period)}</span>
            {!hasToday && (
              <button type="button" onClick={() => go(view, todayIso)} className="ml-2 h-8 rounded-lg px-2.5 text-sm font-medium text-brand hover:bg-brand-tint">
                {view === "calendar" ? "This month" : "This week"}
              </button>
            )}
          </div>
        </div>

        <div className="inline-flex self-start rounded-lg bg-page p-1 lg:self-auto" role="tablist" aria-label="View">
          {VIEW_TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              onClick={() => view !== id && go(id, at)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm",
                view === id ? "bg-white font-semibold text-ink shadow-sm" : "font-medium text-muted hover:text-ink"
              )}
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className={cn("transition-opacity", pending && "pointer-events-none opacity-50")} aria-busy={pending}>
        {view === "timeline" && <TimelineView days={period} shift={shift} todayIso={todayIso} />}
        {view === "table" && <TableView days={period} shift={shift} todayIso={todayIso} />}
        {view === "calendar" && <CalendarView days={period} todayIso={todayIso} />}
      </div>

      {/* Summary for the period */}
      <div className="flex flex-col gap-4 border-t border-line bg-page/60 px-4 py-4 sm:px-5 xl:flex-row xl:items-center xl:justify-between">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 lg:grid-cols-7">
          {summary.map(({ label, value, bar }) => (
            <div key={label} className="flex gap-2.5">
              <span className={cn("w-[3px] flex-shrink-0 rounded-full", bar)} aria-hidden />
              <div>
                <dt className="text-xs text-muted whitespace-nowrap">{label}</dt>
                <dd className="text-sm font-semibold text-ink tabular-nums whitespace-nowrap">{value}</dd>
              </div>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted whitespace-nowrap">
          Shift <span className="font-semibold text-ink">{clock(shift.start)} – {clock(shift.end)}</span>
        </p>
      </div>
    </section>
  )
}
