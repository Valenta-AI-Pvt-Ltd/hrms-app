"use client"

import { useRef, useState, useTransition, type Ref } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ArrowRight, CalendarDays, ChartGantt, ChevronLeft, ChevronRight, Table2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { attendanceTotals, dayOfMoment, MAX_DAYS, monthOf, reach, readPeriod, samePeriod, stepPeriod, VIEWS, weekOf, type AttendanceRow, type AttendanceView, type DayState, type Period } from "@/lib/attendance"
import { clockLabel, type Shift } from "@/lib/shift"
import { cn } from "@/lib/utils"
import { hhmm, LiveTimer, minutesOf, useNow, workedMinutes } from "./attendance-time"
import { SpotLabel, spotText } from "./spot"

const VIEW_TABS = { timeline: { label: "Timeline", icon: ChartGantt }, table: { label: "Table", icon: Table2 }, calendar: { label: "Calendar", icon: CalendarDays } }

type Look = { word: string; chip: string; dot: string; row?: string; bar?: string }
const LOOK: Record<DayState, Look> = {
  present: { word: "Present", chip: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
  in_progress: { word: "In progress", chip: "bg-brand-tint text-brand-dark", dot: "bg-brand", row: "bg-brand-tint/40" },
  no_checkout: { word: "No check-out", chip: "bg-red-50 text-red-700", dot: "bg-red-400" },
  leave: { word: "Leave", chip: "bg-amber-100 text-amber-900", dot: "bg-amber-400", bar: "bg-amber-400" },
  half_leave: { word: "Leave", chip: "bg-amber-100 text-amber-900", dot: "bg-amber-400", bar: "bg-amber-200" },
  holiday: { word: "Holiday", chip: "bg-indigo-50 text-indigo-800", dot: "bg-indigo-400", row: "bg-indigo-50/40", bar: "bg-indigo-300" },
  weekend: { word: "Weekend", chip: "bg-amber-50 text-amber-800", dot: "bg-gray-300", row: "bg-amber-50/40" },
  absent: { word: "Absent", chip: "bg-red-50 text-red-700", dot: "bg-red-500" },
  today: { word: "Not checked in", chip: "bg-page text-muted", dot: "bg-gray-400", row: "bg-brand-tint/40" },
  upcoming: { word: "Upcoming", chip: "bg-page text-muted", dot: "bg-gray-200" },
  outside: { word: "Not employed", chip: "bg-page text-muted", dot: "bg-gray-200" },
}
const wordOf = (d: AttendanceRow) => LOOK[d.state].word + (d.half ? (d.state === "half_leave" ? " · ½ day" : " · ½ leave") : "")

function Pay({ d }: { d: AttendanceRow }) {
  if (d.state === "in_progress") return <span className="text-xs text-muted">Pending check-out{d.payable ? " · ½ day payable" : ""}</span>
  if (d.payable === null || d.state === "outside") return null
  if (d.payable === 0) return <span className="text-xs font-semibold text-red-700">Not payable</span>
  return <span className="text-xs font-semibold text-emerald-700">{d.payable === 0.5 ? "½ day payable" : "Payable"}</span>
}

const detailOf = (d: AttendanceRow) =>
  [d.checkIn && (d.home ? "Work from home" : "Office"), d.state === "weekend" && "Weekend", d.detail].filter(Boolean).join(" · ")

/** When the work of a day started and ended: for the bars in minutes on the company's clock, in words on the person's own clock. */
function useSpans() {
  const show = useDisplay()
  const zone = show.companyTimeZone
  const now = useNow(30000)
  return {
    now,
    spanOf(d: AttendanceRow): { start: number; end: number | null } | null {
      if (!d.checkIn) return null
      const end = d.checkOut ?? (d.state === "in_progress" ? now?.toISOString() : null)
      // Work past midnight fills the rest of its day
      return { start: minutesOf(d.checkIn, zone), end: !end ? null : dayOfMoment(end, zone) > d.date ? 24 * 60 : minutesOf(end, zone) }
    },
    times: (d: AttendanceRow) => (d.checkIn ? `${show.time(d.checkIn)} – ${d.checkOut ? show.time(d.checkOut) : "not yet out"}` : "—"),
  }
}

/* ---------------- Timeline ---------------- */

const COLS = "grid grid-cols-[5.5rem_minmax(16rem,1fr)_12rem_5.5rem_8.5rem] gap-x-4 px-4 sm:px-5"
const head = "text-[11px] font-semibold uppercase tracking-wide text-muted"

function TimelineView({ days, shift, todayIso }: ViewProps) {
  const show = useDisplay()
  const { now, spanOf, times } = useSpans()
  const spans = days.map(spanOf)
  // Wide enough for the shift with an hour around it, and for anyone who came earlier or left later
  const from = Math.floor(Math.min(shift.start - 60, ...spans.flatMap((s) => (s ? [s.start] : []))) / 60) * 60
  const to = Math.ceil(Math.max(shift.end + 60, ...spans.flatMap((s) => (s?.end ? [s.end] : []))) / 60) * 60
  const pos = (m: number) => ((m - from) / (to - from)) * 100
  const bar = (start: number, end: number) => ({ left: `${pos(start)}%`, width: `${Math.max(0.6, pos(end) - pos(start))}%` })

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[860px]" role="table" aria-label="Attendance per day">
        <div role="row" className={cn(COLS, "items-center border-b border-line py-3")}>
          <span role="columnheader" className={head}>Day</span>
          <span role="columnheader" className="flex justify-between text-[11px] tabular-nums text-muted">
            <span className="sr-only">Time worked, from </span>
            {[0, 1, 2, 3, 4].map((i) => <span key={i}>{clockLabel(from + ((to - from) / 4) * i).replace(":00", "")}</span>)}
          </span>
          <span role="columnheader" className={head}>In – out</span>
          <span role="columnheader" className={head}>Worked</span>
          <span role="columnheader" className={head}>Status</span>
        </div>
        {days.map((d, i) => {
          const look = LOOK[d.state]
          const s = spans[i]
          const live = d.state === "in_progress"
          const worked = workedMinutes(d, live ? now : null)
          const detail = detailOf(d)
          return (
            <div role="row" key={d.date} className={cn(COLS, "items-center border-b border-line py-3.5", look.row)}>
              <div role="cell">
                <p className="text-sm font-semibold text-ink">{show.day(d.date, { weekday: "short" })}</p>
                <p className={cn("inline-block text-xs tabular-nums", d.date === todayIso ? "rounded bg-brand px-1.5 py-0.5 font-semibold text-white" : "text-muted")}>{show.day(d.date, { day: "numeric", month: "short" })}</p>
              </div>
              <div role="cell" aria-hidden className="relative h-3 rounded-full bg-gray-100">
                <span className="absolute inset-y-0 rounded-full bg-gray-200" style={bar(shift.start, shift.end)} />
                {!s && look.bar && <span className={cn("absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full", look.bar)} style={bar(shift.start, shift.end)} />}
                {s && s.end !== null && s.end >= s.start && <span className={cn("absolute top-1/2 h-2 -translate-y-1/2 rounded-full", live ? STRIPES : "bg-brand")} style={bar(s.start, s.end)} />}
              </div>
              <div role="cell" className="min-w-0">
                <p className="text-sm font-semibold tabular-nums text-ink" suppressHydrationWarning>{times(d)}</p>
                {detail && <p className="truncate text-xs text-muted" title={detail}>{detail}</p>}
                {d.note && <p className="truncate text-xs text-muted" title={d.note}>Note: {d.note}</p>}
                {d.where.in && <p className="flex min-w-0"><SpotLabel spot={d.where.in} /></p>}
              </div>
              <p role="cell" className="text-sm font-semibold tabular-nums text-ink">{worked !== null ? hhmm(worked) : "—"}</p>
              <div role="cell" className="flex flex-col items-start gap-1">
                <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", look.chip)}>{wordOf(d)}</span>
                <Pay d={d} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
const STRIPES = "bg-[repeating-linear-gradient(90deg,var(--color-brand)_0_7px,var(--color-brand-light)_7px_12px)]"

/* ---------------- Table ---------------- */

function TableView({ days, shift, todayIso }: ViewProps) {
  const show = useDisplay()
  const { now, times } = useSpans()
  const th = cn(head, "whitespace-nowrap px-4 py-3 text-left")
  const td = "whitespace-nowrap px-4 py-3"
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] text-sm">
        <thead className="border-b border-line bg-page/60">
          <tr>{["Date", "In – out", "Worked", "Against shift", "Location", "Details", "Status", "Payable"].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {days.map((d) => {
            const worked = workedMinutes(d, d.state === "in_progress" ? now : null)
            const diff = d.checkOut && worked !== null ? worked - (shift.end - shift.start) : null
            return (
              <tr key={d.date} className={cn(d.date === todayIso && "bg-brand-tint/40")}>
                <td className={cn(td, "font-medium text-ink")}>{show.day(d.date, { weekday: "short" })}, {show.day(d.date)}</td>
                <td className={cn(td, "tabular-nums")} suppressHydrationWarning>{times(d)}</td>
                <td className={cn(td, "font-semibold tabular-nums text-ink")}>{worked !== null ? hhmm(worked) : "—"}</td>
                <td className={cn(td, "tabular-nums", diff === null ? "text-muted" : diff < 0 ? "text-amber-800" : "text-emerald-700")}>{diff === null ? "—" : `${diff < 0 ? "−" : "+"}${hhmm(diff)}`}</td>
                <td className="max-w-[14rem] px-4 py-3" title={[d.where.in && `In: ${spotText(d.where.in)}`, d.where.out && `Out: ${spotText(d.where.out)}`, d.where.in?.reason && `Reason: ${d.where.in.reason}`].filter(Boolean).join("\n") || undefined}>{d.where.in ? <SpotLabel spot={d.where.in} /> : <span className="text-muted">—</span>}</td>
                <td className="max-w-[16rem] truncate px-4 py-3 text-muted" title={d.note ?? undefined}>{[detailOf(d), d.note].filter(Boolean).join(" · ") || "—"}</td>
                <td className={td}><span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", LOOK[d.state].chip)}>{wordOf(d)}</span></td>
                <td className={td}><Pay d={d} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/* ---------------- Calendar ---------------- */

function CalendarView({ days, todayIso }: ViewProps) {
  const show = useDisplay()
  const { now } = useSpans()
  const lead = new Date(days[0].date).getUTCDay()
  const cells: (AttendanceRow | null)[] = [...Array<null>(lead).fill(null), ...days]
  while (cells.length % 7) cells.push(null)
  return (
    <div className="p-3 sm:p-4">
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-line bg-line">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => <div key={w} className="bg-page px-1 py-2 text-center text-xs font-medium text-muted sm:px-3 sm:text-left">{w}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={`x${i}`} className="bg-page/50" aria-hidden />
          const worked = workedMinutes(d, d.state === "in_progress" ? now : null)
          const quiet = d.state === "upcoming" || d.state === "outside"
          return (
            <div key={d.date} title={[wordOf(d), detailOf(d)].filter(Boolean).join(" · ")} className={cn("flex min-h-[4.25rem] flex-col p-1.5 sm:min-h-[6.5rem] sm:p-2.5", d.state === "weekend" ? "bg-gray-50" : "bg-white")}>
              <span className={cn("inline-flex h-6 min-w-6 items-center justify-center self-start rounded-full px-1 text-xs font-semibold tabular-nums sm:text-sm", d.date === todayIso ? "bg-brand text-white" : quiet ? "text-gray-500" : "text-ink")}>
                {show.day(d.date, d.date.endsWith("-01") ? { day: "numeric", month: "short" } : { day: "numeric" })}
              </span>
              <span className="sr-only">{wordOf(d)}</span>
              {!quiet && (
                <>
                  {/* Phone: a dot. Larger screens: the status and the hours. */}
                  <span className={cn("mx-auto mb-1 mt-auto h-2 w-2 rounded-full sm:hidden", LOOK[d.state].dot)} aria-hidden />
                  <span aria-hidden className={cn("mt-2 hidden rounded-md px-2 py-1.5 text-xs sm:block", LOOK[d.state].chip)}>
                    <span className="block truncate font-semibold">{wordOf(d)}</span>
                    {(d.checkIn || d.detail) && <span className="block truncate tabular-nums">{d.checkIn ? (d.state === "in_progress" ? <LiveTimer since={d.checkIn} /> : worked !== null && `${hhmm(worked)} hrs`) : d.detail}</span>}
                  </span>
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ---------------- Period, figures and the chosen view ---------------- */

type ViewProps = { days: AttendanceRow[]; shift: Shift; todayIso: string }

export function AttendanceViews({ view, period, ...p }: ViewProps & { view: AttendanceView; period: Period }) {
  const { days, shift, todayIso } = p
  const router = useRouter()
  const pathname = usePathname()
  const [pending, start] = useTransition()
  const fromInput = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState("")
  const { timeZone, companyTimeZone } = useDisplay()
  const otherClock = timeZone !== companyTimeZone
  const now = useNow(60000)

  const go = (to: Period, v: AttendanceView = view) => {
    setProblem("")
    start(() => router.push(`${pathname}?view=${v}&from=${to.from}&to=${to.to}`, { scroll: false }))
  }
  // A date the page would refuse is not opened, so the person sees why
  const open = (to: Period) => {
    if (samePeriod(readPeriod(to, new Date(todayIso)), to)) return go(to)
    setProblem("Choose a date within about a year of today")
  }
  // The other end follows when the two would cross or be too far apart
  const limit = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10)
  const setFrom = (from: string) => open({ from, to: period.to < from || period.to > limit(from, MAX_DAYS - 1) ? from : period.to })
  const setTo = (to: string) => open({ from: period.from > to || period.from < limit(to, 1 - MAX_DAYS) ? to : period.from, to })

  const presets = [["This week", weekOf(todayIso)], ["Next week", weekOf(todayIso, 1)], ["This month", monthOf(todayIso)]] as const
  const limits = reach(todayIso)
  const isPreset = presets.some(([, x]) => samePeriod(x, period))
  const totals = attendanceTotals(days, todayIso)
  const minutes = days.reduce((a, d) => a + (workedMinutes(d, d.state === "in_progress" ? now : null) ?? 0), 0)
  const figures = [["Payable days", totals.payable], ["Present", totals.present], ["Leave", totals.leave], ["Holidays", totals.holidays], ["Weekends", totals.weekends]] as const

  const arrow = "flex h-10 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-line bg-white text-ink hover:bg-page sm:w-10"
  const date = "h-10 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-1.5 text-[13px] font-medium text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 sm:px-3 sm:text-sm"
  const chip = (on: boolean) => cn("h-9 whitespace-nowrap rounded-full border px-4 text-sm font-medium", on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:bg-page")

  return (
    <>
      <section aria-label="Period" className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-line bg-white px-4 py-3.5">
        <div className="flex w-full items-end gap-1.5 sm:w-auto sm:gap-2">
          <button type="button" onClick={() => go(stepPeriod(period, -1))} className={arrow} aria-label="Earlier"><ChevronLeft className="h-4 w-4" aria-hidden /></button>
          <label className="min-w-0 flex-1 sm:w-40"><span className="mb-1 block text-xs font-medium text-ink">From</span>
            <DateBox ref={fromInput} value={period.from} limits={limits} onPick={setFrom} className={date} /></label>
          <ArrowRight className="mb-3 hidden h-4 w-4 flex-shrink-0 text-muted sm:block" aria-hidden />
          <label className="min-w-0 flex-1 sm:w-40"><span className="mb-1 block text-xs font-medium text-ink">To</span>
            <DateBox value={period.to} limits={limits} onPick={setTo} className={date} /></label>
          <button type="button" onClick={() => go(stepPeriod(period, 1))} className={arrow} aria-label="Later"><ChevronRight className="h-4 w-4" aria-hidden /></button>
        </div>
        <div className="flex flex-wrap gap-2">
          {presets.map(([label, x]) => <button key={label} type="button" aria-pressed={samePeriod(x, period)} onClick={() => go(x)} className={chip(samePeriod(x, period))}>{label}</button>)}
          <button type="button" aria-pressed={!isPreset} onClick={() => fromInput.current?.focus()} className={chip(!isPreset)}>Custom</button>
        </div>
        {problem && <p role="alert" className="w-full text-sm text-red-600">{problem}</p>}
      </section>

      <dl aria-label="Days in this period" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {figures.map(([label, n], i) => (
          <div key={label} className={cn("rounded-xl border px-4 py-3.5", i === 0 ? "border-brand bg-brand-tint/50" : "border-line bg-white")}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-ink">{n}</dd>
          </div>
        ))}
      </dl>

      <section aria-label="Days" className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex justify-end border-b border-line px-3 py-2.5">
          <div className="inline-flex rounded-lg bg-page p-1" role="group" aria-label="View">
            {VIEWS.map((v) => {
              const { label, icon: Icon } = VIEW_TABS[v]
              return (
                // A calendar is most useful for a whole month
                <button key={v} type="button" aria-pressed={view === v} onClick={() => view !== v && go(v === "calendar" ? monthOf(period.from) : period, v)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm", view === v ? "bg-white font-semibold text-ink shadow-sm" : "font-medium text-muted hover:text-ink")}>
                  <Icon className="h-4 w-4" aria-hidden /> {label}
                </button>
              )
            })}
          </div>
        </div>
        <div className={cn("transition-opacity", pending && "pointer-events-none opacity-50")} aria-busy={pending}>
          {view === "timeline" && <TimelineView {...p} />}
          {view === "table" && <TableView {...p} />}
          {view === "calendar" && <CalendarView {...p} />}
        </div>
        <footer className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3.5 text-xs text-muted sm:px-5">
          <Key cls="bg-gray-200">Shift {clockLabel(shift.start)} – {clockLabel(shift.end)}</Key>
          {otherClock && <span>The shift{view === "timeline" && ", the scale and the bars"} use company time. Check-in and check-out are in your own time.</span>}
          {view === "timeline" && <><Key cls="bg-brand">Time worked</Key><Key cls={STRIPES}>In progress</Key></>}
          <span className="sm:ml-auto">Absent <strong className="tabular-nums text-ink">{totals.absent}</strong></span>
          <span>Hours worked <strong className="tabular-nums text-ink">{hhmm(minutes)}</strong></span>
        </footer>
      </section>
    </>
  )
}

/**
 * A date box that lets the person finish typing. Every key can already make a valid date ("0002" on the
 * way to 2026), so typed dates count on Enter or when the box is left. A day picked in the calendar
 * of the browser counts at once.
 */
function DateBox({ ref, value, limits, onPick, className }: { ref?: Ref<HTMLInputElement>; value: string; limits: Period; onPick: (iso: string) => void; className: string }) {
  const [text, setText] = useState(value)
  const [shown, setShown] = useState(value)
  const typing = useRef(false)
  if (shown !== value) {
    // Another period was opened
    setShown(value)
    setText(value)
  }
  const done = (iso: string) => {
    typing.current = false
    setText(value) // the new period brings its own date; an unfinished or refused one goes away
    if (iso && iso !== value) onPick(iso)
  }
  return (
    <input
      ref={ref}
      type="date"
      min={limits.from}
      max={limits.to}
      value={text}
      onKeyDown={(e) => {
        if (e.key === "Enter") done(e.currentTarget.value)
        else if (e.key !== "Tab") typing.current = true
      }}
      onChange={(e) => {
        setText(e.target.value)
        if (!typing.current) done(e.target.value)
      }}
      onBlur={(e) => done(e.target.value)}
      className={className}
    />
  )
}

function Key({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><span className={cn("h-2 w-6 rounded-full", cls)} aria-hidden />{children}</span>
}
