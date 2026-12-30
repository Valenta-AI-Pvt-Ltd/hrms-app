import "server-only"
import { attendanceDay } from "@/lib/attendance"
import { isoDay, zonedParts } from "@/lib/dates"
import { dayOff } from "@/lib/holidays"
import { partOn } from "@/lib/leave-fields"
import { unscopedPrisma } from "@/lib/prisma"
import { parseShift } from "@/lib/shift"
import { groupBy } from "@/lib/analytics/people"
import { plusDays } from "@/lib/analytics/period"
import { calendars, days, idsWhere, type Person, type Scope } from "@/server/analytics/scope"

/*
 * What each day was for each person, by the same rules as the Attendance and Loss of pay pages
 * (lib/attendance.ts). Charts only add these up.
 */

export type DayFact = {
  person: Person
  day: number // milliseconds, midnight UTC
  expected: number // 0, 0.5 or 1: days of work expected, after leave, holidays and weekends
  present: number
  absent: number
  home: boolean
  hours: number | null
  checkedIn: boolean
  late: boolean
  early: boolean
  extra: number // hours above the length of the shift
}
export const TRACKED_DAYS = 30 // as on the Loss of pay page: who never checked in lately does not use attendance

/**
 * Minutes after midnight in a time zone. Asking the calendar is slow and there are tens of thousands of check-ins,
 * so it is asked once per quarter of an hour: clocks only change at the start of one.
 */
export function clockIn(timeZone: string): (d: Date) => number {
  const QUARTER = 900_000
  const starts = new Map<number, number>()
  return (d) => {
    const q = Math.floor(d.getTime() / QUARTER)
    let start = starts.get(q)
    if (start === undefined) { const p = zonedParts(timeZone, new Date(q * QUARTER)); starts.set(q, (start = p.hour * 60 + p.minute)) }
    return (start + Math.floor((d.getTime() - q * QUARTER) / 60_000)) % 1440
  }
}

export async function dayFacts(s: Scope, from: Date, to: Date): Promise<{ facts: DayFact[]; notTracked: Person[] }> {
  const until = to < s.today ? to : s.today
  const [records, leaves, used, ctxOf, first] = await Promise.all([
    unscopedPrisma.attendanceRecord.findMany({
      where: { orgId: s.orgId, ...idsWhere(s), date: { gte: from, lte: until }, checkIn: { not: null } },
      select: { employeeId: true, date: true, checkIn: true, checkOut: true, hoursWorked: true, status: true },
    }),
    approvedLeave(s, from, until),
    unscopedPrisma.attendanceRecord.groupBy({ by: ["employeeId"], where: { orgId: s.orgId, ...idsWhere(s), checkIn: { not: null }, date: { gte: plusDays(from, -TRACKED_DAYS), lte: until } } }),
    calendars(s, from, until),
    unscopedPrisma.attendanceRecord.aggregate({ where: { orgId: s.orgId, checkIn: { not: null } }, _min: { date: true } }),
  ])
  const record = new Map(records.map((r) => [r.employeeId + r.date.getTime(), r]))
  const tracked = new Set(used.map((u) => u.employeeId))
  const leaveOf = groupBy(leaves, (l) => l.employeeId)
  // Before the first check-in of the company nobody used attendance, so nobody was absent
  const began = first._min.date
  const all = began ? days(from > began ? from : began, until) : []
  const minutes = clockIn(s.settings.timezone)
  const grace = s.settings.lateAfterMinutes
  const facts: DayFact[] = []

  for (const person of s.people) {
    if (!tracked.has(person.id)) continue
    const ctx = ctxOf(person)
    const mine = leaveOf.get(person.id) ?? []
    const shift = parseShift(person.shiftTimings)
    for (const date of all) {
      const off = dayOff(ctx, date)
      const r = record.get(person.id + date.getTime())
      const bits = off ? [] : mine.flatMap((l) => { const part = partOn(l, date); return part ? [{ name: "", isPaid: true, half: part !== "full" }] : [] })
      const row = attendanceDay({ date, today: s.today, off, record: r && { ...r, checkOutNote: null }, leaves: bits, joined: person.joinDate, left: person.exitDate })
      if (row.state === "outside" || (off && !r)) continue
      const size = off || (row.state === "leave" && !r) ? 0 : row.half ? 0.5 : 1
      const passed = date < s.today
      const at = r?.checkIn ? minutes(r.checkIn) : null
      const out = r?.checkOut && isoDay(r.checkOut) === isoDay(r.checkIn!) ? minutes(r.checkOut) : null
      facts.push({
        person, day: date.getTime(), expected: size, present: r ? size : 0, absent: !r && passed ? size : 0, home: r?.status === "wfh", hours: r?.checkOut ? r.hoursWorked : null, checkedIn: !!r,
        // A half day of leave moves the start or the end, so such a day is never late or early
        late: !off && !row.half && at !== null && at > shift.start + grace,
        early: !off && !row.half && out !== null && out < shift.end - grace,
        extra: r?.checkOut && r.hoursWorked && !row.half ? Math.max(0, r.hoursWorked - (shift.end - shift.start) / 60) : 0,
      })
    }
  }
  const notTracked = s.people.filter((p) => !tracked.has(p.id) && p.status !== "SEPARATED")
  return { facts, notTracked }
}

export const approvedLeave = (s: Scope, from: Date, to: Date) =>
  unscopedPrisma.leaveRequest.findMany({
    where: { orgId: s.orgId, ...idsWhere(s), status: { in: ["APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: to }, toDate: { gte: from } },
    select: { employeeId: true, fromDate: true, toDate: true, isHalfDay: true, fromHalf: true, toHalf: true, leaveTypeId: true },
  })

export type LeaveDay = { person: Person; day: number; size: number; typeId: string }
/** Approved leave, day by day: only working days of the person, half days as 0.5. */
export async function leaveDays(s: Scope, from: Date, to: Date): Promise<LeaveDay[]> {
  const [leaves, ctxOf] = await Promise.all([approvedLeave(s, from, to), calendars(s, from, to)])
  const byId = new Map(s.people.map((p) => [p.id, p]))
  return leaves.flatMap((l) => {
    const person = byId.get(l.employeeId)
    if (!person) return []
    const ctx = ctxOf(person)
    return days(l.fromDate > from ? l.fromDate : from, l.toDate < to ? l.toDate : to).filter((d) => !dayOff(ctx, d)).map((d) => ({ person, day: d.getTime(), size: partOn(l, d) === "full" ? 1 : 0.5, typeId: l.leaveTypeId }))
  })
}

export type Sum = { expected: number; present: number; absent: number }
export const add = (facts: DayFact[]): Sum => facts.reduce((n, f) => ({ expected: n.expected + f.expected, present: n.present + f.present, absent: n.absent + f.absent }), { expected: 0, present: 0, absent: 0 })
/** Rates leave out today: it is not decided yet. */
export const decided = (s: Scope, facts: DayFact[]) => facts.filter((f) => f.day < s.today.getTime())
