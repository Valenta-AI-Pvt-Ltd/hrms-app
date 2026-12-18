import "server-only"
import { DAY_MS, isoDay, mondayOf } from "@/lib/dates"
import { contextFor, isWorkingDay, loadCalendar } from "@/lib/holidays"
import { unscopedPrisma } from "@/lib/prisma"
import { BREAK } from "@/lib/time-log"
import { SENT } from "@/server/timesheet-lock"

/*
 * Figures about someone's timesheets for Home, the profile and the Projects and Schedule tabs.
 * A week from before timesheets were per day, sent as a whole, counts as it was sent.
 */

const plus = (day: Date, days: number) => new Date(day.getTime() + days * DAY_MS)

/** Work per project and day, oldest first. Breaks are left out. */
export async function workBetween(orgId: string, employeeId: string, from: Date, to: Date) {
  const own = { orgId, employeeId }
  const [logs, sheets] = await Promise.all([
    unscopedPrisma.timeLog.findMany({ where: { ...own, date: { gte: from, lte: to }, minutes: { gt: 0 }, project: { not: BREAK } }, select: { date: true, project: true, minutes: true } }),
    unscopedPrisma.timesheet.findMany({
      where: { ...own, weekStart: { gte: mondayOf(from), lte: to }, status: { in: SENT } },
      select: { day: true, weekStart: true, entries: { where: { date: { gte: from, lte: to }, hours: { gt: 0 } }, select: { date: true, project: true, hours: true } } },
    }),
  ])
  const sentDays = new Set(sheets.flatMap((s) => (s.day ? [isoDay(s.day)] : [])))
  const weeks = sheets.filter((s) => !s.day)
  const sentWeeks = new Set(weeks.map((s) => s.weekStart.getTime()))
  return [
    ...logs
      .filter((l) => !sentWeeks.has(mondayOf(l.date).getTime()))
      .map((l) => ({ date: isoDay(l.date), project: l.project, hours: l.minutes! / 60, submitted: sentDays.has(isoDay(l.date)) })),
    ...weeks.flatMap((s) => s.entries).map((e) => ({ date: isoDay(e.date), project: e.project ?? "Other", hours: e.hours, submitted: true })),
  ].sort((a, b) => a.date.localeCompare(b.date))
}

export type SheetWeek = { week: string; minutes: number; status: "none" | "draft" | "submitted" | "approved" }

/** Hours and status of whole weeks. A week is sent when every day with work on it is sent. */
export async function weekTotals(orgId: string, employeeId: string, mondays: Date[]): Promise<SheetWeek[]> {
  if (!mondays.length) return []
  const times = mondays.map((m) => m.getTime())
  const own = { orgId, employeeId }
  const [logs, sheets] = await Promise.all([
    unscopedPrisma.timeLog.groupBy({ by: ["date"], where: { ...own, date: { gte: new Date(Math.min(...times)), lt: plus(new Date(Math.max(...times)), 7) } }, _sum: { minutes: true } }),
    unscopedPrisma.timesheet.findMany({ where: { ...own, weekStart: { in: mondays } }, select: { weekStart: true, day: true, status: true, totalHours: true } }),
  ])
  return mondays.map((m): SheetWeek => {
    const week = isoDay(m)
    const mine = sheets.filter((s) => s.weekStart.getTime() === m.getTime())
    const whole = mine.find((s) => !s.day && SENT.includes(s.status))
    if (whole) return { week, minutes: Math.round(whole.totalHours * 60), status: whole.status as SheetWeek["status"] }
    const days = logs.filter((l) => mondayOf(l.date).getTime() === m.getTime())
    const states = days.map((d) => mine.find((s) => s.day?.getTime() === d.date.getTime())?.status ?? "draft")
    const status = !days.length ? "none" : states.every((s) => s === "approved") ? "approved" : states.every((s) => SENT.includes(s)) ? "submitted" : "draft"
    return { week, minutes: days.reduce((a, d) => a + (d._sum.minutes ?? 0), 0), status }
  })
}

/** Working days of the last seven, before today, that were not sent yet. Leave and holidays do not count. */
export async function daysToSend(orgId: string, employeeId: string, today: Date): Promise<string[]> {
  const from = plus(today, -7)
  const to = plus(today, -1)
  const own = { orgId, employeeId }
  const [calendar, who, leave, sheets] = await Promise.all([
    loadCalendar(orgId, from, to),
    unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { joinDate: true, locationId: true } }),
    unscopedPrisma.leaveRequest.findMany({
      where: { ...own, status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: to }, toDate: { gte: from } },
      select: { fromDate: true, toDate: true },
    }),
    unscopedPrisma.timesheet.findMany({ where: { ...own, weekStart: { gte: mondayOf(from) }, status: { in: SENT } }, select: { day: true, weekStart: true } }),
  ])
  const context = contextFor(calendar, who?.locationId ?? null)
  const sent = (d: Date) => sheets.some((s) => (s.day ? s.day.getTime() === d.getTime() : s.weekStart.getTime() === mondayOf(d).getTime()))
  return Array.from({ length: 7 }, (_, i) => plus(from, i))
    .filter((d) => isWorkingDay(context, d) && !(who?.joinDate && d < who.joinDate) && !leave.some((l) => l.fromDate <= d && l.toDate >= d) && !sent(d))
    .map(isoDay)
}
