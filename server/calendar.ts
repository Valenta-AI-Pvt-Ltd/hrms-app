import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { DAY_MS, isoDay } from "@/lib/dates"
import { contextFor, dayOff, isWorkingDay, loadCalendar } from "@/lib/holidays"
import { partOn } from "@/lib/leave-fields"
import { unscopedPrisma } from "@/lib/prisma"
import { ACTIVE_STATUSES } from "@/server/employees-people"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"

export type CalendarKind = "holiday" | "leave" | "away" | "birthday" | "anniversary" | "due"
export type CalendarEvent = { date: string; kind: CalendarKind; title: string; note?: string; href?: string }
export type CalendarMonth = { month: string; today: string; daysOff: string[]; events: CalendarEvent[] }

/** The month asked for, if it is within two years of today. */
export function monthOf(asked: string | undefined, today: Date) {
  const now = isoDay(today).slice(0, 7)
  if (!asked || !/^\d{4}-(0[1-9]|1[0-2])$/.test(asked)) return now
  return Math.abs(Number(asked.slice(0, 4)) - today.getUTCFullYear()) <= 2 ? asked : now
}

/**
 * One month for one person: holidays, their own leave, goals and jobs, birthdays and work
 * anniversaries. Who else is away: HR sees everybody; others see their department, their
 * manager and the people who report to them. Never the leave type or reason, and no birth year.
 */
export async function calendarMonth(actor: Actor, month: string, today: Date): Promise<CalendarMonth> {
  const { orgId } = actor
  const base = `/${actor.orgSlug}`
  const from = new Date(`${month}-01T00:00:00Z`)
  const year = from.getUTCFullYear()
  const to = new Date(Date.UTC(year, from.getUTCMonth() + 1, 0))
  const id = actor.employeeId ?? "none"
  const self = await unscopedPrisma.employee.findFirst({ where: { id, orgId }, select: { departmentId: true, managerId: true, locationId: true } })
  const active: Prisma.EmployeeWhereInput = { orgId, status: { in: [...ACTIVE_STATUSES] } }
  const near: Prisma.EmployeeWhereInput = PROFILE_REVIEWERS.includes(actor.role)
    ? {}
    : { OR: [{ managerId: id }, ...(self?.departmentId ? [{ departmentId: self.departmentId }] : []), ...(self?.managerId ? [{ id: self.managerId }] : [])] }

  const within = { gte: from, lte: to }
  const [cal, leaves, people, goals, jobs] = await Promise.all([
    loadCalendar(orgId, from, to),
    unscopedPrisma.leaveRequest.findMany({
      where: {
        orgId,
        fromDate: { lte: new Date(to.getTime() + DAY_MS - 1) },
        toDate: { gte: from },
        OR: [
          { employeeId: id, status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] } },
          { employeeId: { not: id }, status: { in: ["APPROVED", "AUTO_APPROVED"] }, employee: { AND: [active, near] } },
        ],
      },
      select: {
        employeeId: true, fromDate: true, toDate: true, status: true, isHalfDay: true, fromHalf: true, toHalf: true,
        leaveType: { select: { name: true } },
        employee: { select: { firstName: true, lastName: true, locationId: true } },
      },
    }),
    unscopedPrisma.employee.findMany({
      where: { ...active, OR: [{ dateOfBirth: { not: null } }, { joinDate: { not: null } }] },
      select: { id: true, firstName: true, lastName: true, dateOfBirth: true, joinDate: true },
    }),
    unscopedPrisma.goal.findMany({ where: { orgId, employeeId: id, dueDate: within }, select: { id: true, title: true, dueDate: true } }),
    unscopedPrisma.workJob.findMany({ where: { orgId, done: false, endDate: within, members: { some: { employeeId: id } } }, select: { name: true, endDate: true } }),
  ])

  const mine = contextFor(cal, self?.locationId ?? null)
  const events: CalendarEvent[] = []
  for (const h of cal.holidays)
    if (!h.locationId || h.locationId === self?.locationId) events.push({ date: h.date, kind: "holiday", title: h.name, note: h.isOptional ? "Optional holiday" : "Holiday" })

  for (const l of leaves) {
    const own = l.employeeId === id
    const ctx = own ? mine : contextFor(cal, l.employee.locationId)
    const name = `${l.employee.firstName} ${l.employee.lastName}`.trim()
    const start = Math.max(new Date(isoDay(l.fromDate)).getTime(), from.getTime())
    for (let t = start; t <= Math.min(l.toDate.getTime(), to.getTime()); t += DAY_MS) {
      if (!isWorkingDay(ctx, new Date(t))) continue
      const date = isoDay(new Date(t))
      if (own)
        events.push({ date, kind: "leave", title: l.leaveType.name, note: [partOn(l, new Date(t)) !== "full" && "Half day", l.status === "PENDING" ? "Waiting for approval" : "Approved"].filter(Boolean).join(", "), href: `${base}/leave` })
      else events.push({ date, kind: "away", title: name, note: "On leave", href: `${base}/people/${l.employeeId}` })
    }
  }

  // 29 February falls on 1 March in other years
  const thisYear = (d: Date) => new Date(Date.UTC(year, d.getUTCMonth(), d.getUTCDate()))
  const inMonth = (d: Date) => d >= from && d <= to
  for (const p of people) {
    const name = `${p.firstName} ${p.lastName}`.trim()
    const href = `${base}/people/${p.id}`
    if (p.dateOfBirth && inMonth(thisYear(p.dateOfBirth))) events.push({ date: isoDay(thisYear(p.dateOfBirth)), kind: "birthday", title: name, note: "Birthday", href })
    const years = p.joinDate ? year - p.joinDate.getUTCFullYear() : 0
    if (p.joinDate && years > 0 && inMonth(thisYear(p.joinDate)))
      events.push({ date: isoDay(thisYear(p.joinDate)), kind: "anniversary", title: name, note: `${years} ${years === 1 ? "year" : "years"} at work`, href })
  }
  for (const g of goals) events.push({ date: isoDay(g.dueDate!), kind: "due", title: g.title, note: "Goal due", href: `${base}/performance/goals/${g.id}` })
  for (const j of jobs) events.push({ date: isoDay(j.endDate!), kind: "due", title: j.name, note: "Job ends", href: `${base}?tab=jobs` })

  const daysOff: string[] = []
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) if (dayOff(mine, new Date(t))) daysOff.push(isoDay(new Date(t)))
  return { month, today: isoDay(today), daysOff, events: events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)) }
}
