import "server-only"
import type { Actor } from "@/lib/access"
import { attendanceDay, readPeriod, spotsOf, type AttendanceRow, type Period, type Spot } from "@/lib/attendance"
import { everyoneUnder } from "@/lib/it-assets"
import { isHr } from "@/server/it-assets"
import { DAY_MS, isoDay, orgToday } from "@/lib/dates"
import { dayOff, employeeContext } from "@/lib/holidays"
import { leaveOnDay } from "@/lib/loss-of-pay"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { parseShift, type Shift } from "@/lib/shift"

export type MyAttendance = { todayIso: string; today: AttendanceRow; period: Period; days: AttendanceRow[]; shift: Shift; name: string }

/** The person's own attendance: today, and every day of the period that was asked for. Null without an employee record. */
export async function myAttendance(actor: Actor, asked: { from?: string; to?: string; view?: string }): Promise<MyAttendance | null> {
  const { orgId, employeeId } = actor
  if (!employeeId) return null
  const today = orgToday((await getOrgSettings(orgId)).timezone)
  const period = readPeriod(asked, today)
  const first = new Date(period.from)
  const last = new Date(period.to)
  // Today is always shown at the top, also when another period is open
  const from = first < today ? first : today
  const to = last > today ? last : today
  const own = { orgId, employeeId }

  const [records, leaves, calendar, me] = await Promise.all([
    unscopedPrisma.attendanceRecord.findMany({ where: { ...own, date: { gte: from, lte: to } } }),
    unscopedPrisma.leaveRequest.findMany({
      where: { ...own, status: { in: ["APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: to }, toDate: { gte: from } },
      select: { fromDate: true, toDate: true, isHalfDay: true, fromHalf: true, toHalf: true, lopDays: true, leaveType: { select: { name: true, isPaid: true } } },
      orderBy: { createdAt: "asc" },
    }),
    employeeContext(orgId, employeeId, from, to),
    unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { firstName: true, lastName: true, displayName: true, shiftTimings: true, joinDate: true, exitDate: true } }),
  ])
  if (!me) return null // the session can still name an employee record that was removed
  // Loss of pay is the last working days of a leave, so it needs the holidays of the whole leave
  const outside = leaves.filter((l) => l.lopDays && (l.fromDate < from || l.toDate > to))
  const wide = outside.length
    ? await employeeContext(orgId, employeeId, new Date(Math.min(from.getTime(), ...outside.map((l) => l.fromDate.getTime()))), new Date(Math.max(to.getTime(), ...outside.map((l) => l.toDate.getTime()))))
    : calendar
  const byDate = new Map(records.map((r) => [r.date.getTime(), r]))
  const dayAt = (date: Date) => {
    const covering = leaves.filter((x) => x.fromDate <= date && x.toDate >= date)
    return attendanceDay({
      date, today, off: dayOff(calendar, date), optional: calendar.optional.get(isoDay(date)), record: byDate.get(date.getTime()),
      leaves: covering.flatMap((l) => leaveOnDay(wide, l, date)), joined: me.joinDate, left: me.exitDate,
    })
  }
  const length = Math.round((last.getTime() - first.getTime()) / DAY_MS) + 1
  return {
    todayIso: isoDay(today),
    today: dayAt(today),
    period,
    days: Array.from({ length }, (_, i) => dayAt(new Date(first.getTime() + i * DAY_MS))),
    shift: parseShift(me.shiftTimings),
    name: me.displayName ?? `${me.firstName} ${me.lastName}`,
  }
}

export type OutsideCheckIn = { id: string; date: string; name: string; checkIn: string | null; spot: Spot }

/**
 * Check-ins at the office that were outside its area or came with a reason (no location), in a period,
 * for the people this person looks after: HR everyone, a manager everyone under them. Null for anyone
 * else, so the list is not shown at all. Newest first, at most 200.
 */
export async function outsideCheckIns(actor: Actor, period: Period): Promise<OutsideCheckIn[] | null> {
  const { orgId } = actor
  let ids: string[] | null = null // null: everyone
  if (!isHr(actor)) {
    if (!actor.employeeId) return null
    const people = await unscopedPrisma.employee.findMany({ where: { orgId }, select: { id: true, managerId: true } })
    ids = [...everyoneUnder(people, actor.employeeId)]
    if (!ids.length) return null
  }
  const rows = await unscopedPrisma.attendanceRecord.findMany({
    where: {
      orgId,
      ...(ids ? { employeeId: { in: ids } } : {}),
      date: { gte: new Date(period.from), lte: new Date(period.to) },
      status: { not: "wfh" },
      OR: [{ checkInInside: false }, { checkInReason: { not: null } }],
    },
    orderBy: [{ date: "desc" }, { checkIn: "desc" }],
    take: 200,
    select: {
      id: true, date: true, checkIn: true,
      checkInLat: true, checkInLng: true, checkInInside: true, checkInOffice: true, checkInDistance: true, checkInReason: true,
      employee: { select: { firstName: true, lastName: true, displayName: true } },
    },
  })
  return rows.map((r) => ({
    id: r.id,
    date: isoDay(r.date),
    name: r.employee.displayName || `${r.employee.firstName} ${r.employee.lastName}`.trim(),
    checkIn: r.checkIn?.toISOString() ?? null,
    spot: spotsOf(r).in ?? { position: null, inside: null, office: null, distance: null, reason: r.checkInReason },
  }))
}
