import "server-only"
import type { Actor } from "@/lib/access"
import { attendanceDay, readPeriod, type AttendanceRow, type Period } from "@/lib/attendance"
import { DAY_MS, isoDay, orgToday } from "@/lib/dates"
import { dayOff, employeeContext } from "@/lib/holidays"
import { partOn } from "@/lib/leave-fields"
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
      select: { fromDate: true, toDate: true, isHalfDay: true, fromHalf: true, toHalf: true, leaveType: { select: { name: true, isPaid: true } } },
      orderBy: { createdAt: "asc" },
    }),
    employeeContext(orgId, employeeId, from, to),
    unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { firstName: true, lastName: true, displayName: true, shiftTimings: true, joinDate: true, exitDate: true } }),
  ])
  if (!me) return null // the session can still name an employee record that was removed
  const byDate = new Map(records.map((r) => [r.date.getTime(), r]))
  const dayAt = (date: Date) => {
    const covering = leaves.filter((x) => x.fromDate <= date && x.toDate >= date)
    return attendanceDay({
      date, today, off: dayOff(calendar, date), optional: calendar.optional.get(isoDay(date)), record: byDate.get(date.getTime()),
      leaves: covering.map((l) => ({ name: l.leaveType.name, isPaid: l.leaveType.isPaid, half: partOn(l, date) !== "full" })), joined: me.joinDate, left: me.exitDate,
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
