// What each day of someone's attendance is, and whether it is paid. Pure rules, no database access.
import { DAY_MS, isoDay, orgToday } from "@/lib/dates"
import type { DayOff } from "@/lib/calendar"

export const VIEWS = ["timeline", "table", "calendar"] as const
export type AttendanceView = (typeof VIEWS)[number]

export type DayState =
  | "present"
  | "in_progress" // checked in today, not out yet
  | "no_checkout" // checked in on an earlier day and never out
  | "leave"
  | "half_leave" // half a day of leave and no work on the other half (yet)
  | "holiday"
  | "weekend"
  | "absent"
  | "today" // a working day, not checked in yet
  | "upcoming"
  | "outside" // before joining or after the last day

export type AttendanceRow = {
  date: string
  state: DayState
  detail: string | null // the name of the leave or the holiday
  half: boolean // half the day is leave
  payable: number | null // 0, 0.5 or 1; null while it is not decided
  home: boolean
  checkIn: string | null
  checkOut: string | null
  hours: number | null
  note: string | null
  where: { in: Spot | null; out: Spot | null } // where the person was at check-in and check-out
}

/**
 * Where a check-in or check-out happened. Position is null when the device gave none (a reason may
 * still explain it); inside is null when there was no office to compare with.
 */
export type Spot = { position: { lat: number; lng: number } | null; inside: boolean | null; office: string | null; distance: number | null; reason: string | null }

type SpotFields = {
  checkInLat?: number | null; checkInLng?: number | null; checkInInside?: boolean | null; checkInOffice?: string | null; checkInDistance?: number | null; checkInReason?: string | null
  checkOutLat?: number | null; checkOutLng?: number | null; checkOutInside?: boolean | null; checkOutOffice?: string | null; checkOutDistance?: number | null
}

/** The check-in and check-out places of a record; a side with no position is null. */
export function spotsOf(r: SpotFields | undefined): AttendanceRow["where"] {
  const spot = (lat?: number | null, lng?: number | null, inside?: boolean | null, office?: string | null, distance?: number | null, reason?: string | null): Spot | null => {
    const position = lat == null || lng == null ? null : { lat, lng }
    if (!position && !reason) return null
    return { position, inside: inside ?? null, office: office ?? null, distance: distance ?? null, reason: reason ?? null }
  }
  return {
    in: spot(r?.checkInLat, r?.checkInLng, r?.checkInInside, r?.checkInOffice, r?.checkInDistance, r?.checkInReason),
    out: spot(r?.checkOutLat, r?.checkOutLng, r?.checkOutInside, r?.checkOutOffice, r?.checkOutDistance, null),
  }
}

export type DayFacts = {
  date: Date
  today: Date
  off: DayOff
  optional?: string // an optional holiday: shown, but a working day
  leaves?: { name: string; isPaid: boolean; half: boolean }[] // every approved leave that covers the day
  record?: { checkIn: Date | null; checkOut: Date | null; hoursWorked: number | null; status: string | null; checkOutNote: string | null } & SpotFields
  joined?: Date | null
  left?: Date | null
}

/** All leave of one day together: a whole day, or one or two halves. */
function leaveOf(all: NonNullable<DayFacts["leaves"]>) {
  const parts = all.filter((l) => !l.half).slice(0, 1)
  if (!parts.length) parts.push(...all.slice(0, 2))
  if (!parts.length) return undefined
  const size = (l: { half: boolean }) => (l.half ? 0.5 : 1)
  return {
    name: [...new Set(parts.map((l) => l.name))].join(" + "),
    half: parts.reduce((n, l) => n + size(l), 0) < 1,
    paid: parts.reduce((n, l) => n + (l.isPaid ? size(l) : 0), 0),
  }
}

/**
 * Payable: days worked with a check-out, paid leave, holidays and weekends. Half a day of leave is
 * half a day. Not payable: absence, unpaid leave and a day without a check-out. Today and coming
 * working days are not decided yet, so they count only once they are worked.
 */
export function attendanceDay(f: DayFacts): AttendanceRow {
  const t = f.date.getTime()
  const now = f.today.getTime()
  const r = f.record?.checkIn ? f.record : undefined
  const leave = f.off ? undefined : leaveOf(f.leaves ?? []) // leave is not used up by days that are off anyway
  const half = !!leave?.half
  const paidLeave = leave?.paid ?? 0
  const row = (state: DayState, payable: number | null, detail: string | null = null): AttendanceRow => ({
    date: isoDay(f.date), state, payable, detail, half, home: r?.status === "wfh",
    checkIn: r?.checkIn?.toISOString() ?? null, checkOut: r?.checkOut?.toISOString() ?? null, hours: r?.hoursWorked ?? null, note: r?.checkOutNote ?? null,
    where: spotsOf(r),
  })

  if (r) {
    const name = half ? leave!.name : f.off?.kind === "holiday" ? f.off.name : (f.optional ?? null)
    if (r.checkOut) return row("present", half ? 0.5 + paidLeave : 1, name)
    return t === now ? row("in_progress", half && paidLeave ? paidLeave : null, name) : row("no_checkout", half ? paidLeave : 0, name)
  }
  if ((f.joined && f.date < f.joined) || (f.left && f.date > f.left)) return row("outside", 0)
  if (f.off) return row(f.off.kind, 1, f.off.kind === "holiday" ? f.off.name : null)
  if (leave) return row(half ? "half_leave" : "leave", paidLeave, leave.name)
  if (t === now) return row("today", null, f.optional)
  return t > now ? row("upcoming", null, f.optional) : row("absent", 0, f.optional)
}

/** The figures above the list. A day is counted once, or as two halves. */
export function attendanceTotals(days: AttendanceRow[], todayIso: string) {
  const sum = (part: (d: AttendanceRow) => number) => days.reduce((a, d) => a + part(d), 0)
  const is = (...states: DayState[]) => (d: AttendanceRow) => (states.includes(d.state) ? 1 : 0)
  return {
    payable: sum((d) => d.payable ?? 0),
    present: sum((d) => (d.state === "present" ? (d.half ? 0.5 : 1) : 0)),
    leave: sum((d) => (d.state === "leave" ? 1 : d.half ? 0.5 : 0)),
    holidays: sum(is("holiday")),
    weekends: sum(is("weekend")),
    absent: sum((d) => (d.state === "absent" ? 1 : d.state === "half_leave" && d.date < todayIso ? 0.5 : 0)),
  }
}

export const MAX_DAYS = 92
const REACH = 400 // days before and after today that can be opened
const DATE = /^\d{4}-\d{2}-\d{2}$/
const day = (iso: string | undefined) => (iso && DATE.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? new Date(`${iso}T00:00:00Z`) : null)
const plus = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS)

export type Period = { from: string; to: string }
const period = (from: Date, to: Date): Period => ({ from: isoDay(from), to: isoDay(to) })

/** Sunday to Saturday. */
export const weekOf = (iso: string, weeks = 0): Period => {
  const d = day(iso)!
  const sunday = plus(d, weeks * 7 - d.getUTCDay())
  return period(sunday, plus(sunday, 6))
}
export const monthOf = (iso: string, months = 0): Period => {
  const d = day(iso)!
  return period(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1)), new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0)))
}
export const samePeriod = (a: Period, b: Period) => a.from === b.from && a.to === b.to

/** The period before (-1) or after (1): the next month for a whole month, otherwise as many days. */
export function stepPeriod(p: Period, step: 1 | -1): Period {
  if (samePeriod(p, monthOf(p.from))) return monthOf(p.from, step)
  const [from, to] = [day(p.from)!, day(p.to)!]
  const length = Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1
  return period(plus(from, step * length), plus(to, step * length))
}

/** The first and last day that can be opened. */
export const reach = (todayIso: string): Period => period(plus(day(todayIso)!, -REACH), plus(day(todayIso)!, REACH))

/** The period asked for in the address, or this week (this month for the calendar) when it is missing, wrong, too long or too far away. */
export function readPeriod(asked: { from?: string; to?: string; view?: string }, today: Date): Period {
  const from = day(asked.from)
  const to = day(asked.to)
  const fine = from && to && from <= to && to < plus(from, MAX_DAYS) && from >= plus(today, -REACH) && to <= plus(today, REACH)
  return fine ? period(from, to) : asked.view === "calendar" ? monthOf(isoDay(today)) : weekOf(isoDay(today))
}

/** "2026-12-16" in the company's time zone, for a moment. */
export const dayOfMoment = (moment: string, timeZone: string) => isoDay(orgToday(timeZone, new Date(moment)))
