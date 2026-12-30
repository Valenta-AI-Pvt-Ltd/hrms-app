import "server-only"
import { plusDays } from "@/lib/analytics/period"
import { round, type Table } from "@/lib/analytics/view"
import { DAY_MS } from "@/lib/dates"
import { unscopedPrisma } from "@/lib/prisma"
import { todayLists } from "@/server/analytics/attendance"
import { idsWhere, isActive, nameOf, type Scope } from "@/server/analytics/scope"

/*
 * The lists a manager acts on, below the figures of their team. Names only of their own people,
 * and never the kind of leave: a manager does not see sick leave by name.
 */

const APPROVED = ["APPROVED", "AUTO_APPROVED"] as const
const MAX = 50

/** Approved leave in the next two weeks, soonest first. */
async function away(s: Scope): Promise<Table> {
  const until = plusDays(s.today, 13)
  const byId = new Map(s.people.filter(isActive).map((p) => [p.id, p]))
  const list = await unscopedPrisma.leaveRequest.findMany({ where: { orgId: s.orgId, ...idsWhere(s), status: { in: [...APPROVED] }, fromDate: { lte: until }, toDate: { gte: s.today } }, select: { employeeId: true, fromDate: true, toDate: true, days: true }, orderBy: { fromDate: "asc" }, take: MAX })
  return {
    title: "Away in the next two weeks", sub: "Approved leave only", action: { label: "See who is on leave", href: "/leave/team?tab=on-leave" },
    head: ["Person", "Dates", "Days"],
    rows: list.flatMap((l) => { const p = byId.get(l.employeeId); return p ? [{ label: nameOf(p), cells: [s.show.range(l.fromDate, l.toDate), round(l.days)] }] : [] }),
  }
}

/** People expected today who have not checked in, with their last check-in. */
async function notCheckedIn(s: Scope): Promise<Table> {
  const { notIn } = await todayLists(s)
  const last = new Map((await unscopedPrisma.attendanceRecord.groupBy({ by: ["employeeId"], where: { orgId: s.orgId, employeeId: { in: notIn.map((p) => p.id) }, checkIn: { not: null }, date: { lt: s.today } }, _max: { date: true } })).map((r) => [r.employeeId, r._max.date]))
  const yesterday = plusDays(s.today, -1).getTime()
  return {
    title: "Not checked in today", sub: "Not absent yet: the day is not over",
    head: ["Person", "Shift", "Last check-in", "Status"],
    rows: notIn.slice(0, MAX).map((p) => { const d = last.get(p.id); return { label: nameOf(p), tone: "warn" as const, cells: [p.shiftTimings ?? "–", d ? (d.getTime() === yesterday ? "Yesterday" : s.show.day(d)) : "Never", "Not checked in"] } }),
  }
}

/** Leave requests of the team that wait for an answer, oldest first. */
async function waiting(s: Scope): Promise<Table> {
  const byId = new Map(s.people.map((p) => [p.id, p]))
  const list = await unscopedPrisma.leaveRequest.findMany({ where: { orgId: s.orgId, ...idsWhere(s), status: "PENDING" }, select: { employeeId: true, fromDate: true, toDate: true, days: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: MAX })
  return {
    title: "Waiting for your answer", sub: "Oldest first", action: { label: "Open all requests", href: "/leave/team?tab=requests" },
    head: ["Person", "Dates", "Days", "Waiting"],
    rows: list.flatMap((l) => {
      const p = byId.get(l.employeeId)
      if (!p) return []
      const days = Math.max(0, Math.floor((s.now.getTime() - l.createdAt.getTime()) / DAY_MS))
      return [{ label: nameOf(p), tone: s.now.getTime() - l.createdAt.getTime() > s.settings.approvalReminderDays * DAY_MS ? ("warn" as const) : ("none" as const), cells: [s.show.range(l.fromDate, l.toDate), round(l.days), days === 0 ? "Today" : `${days} ${days === 1 ? "day" : "days"}`] }]
    }),
  }
}

/** Open goals of the team whose due date has passed. */
async function lateGoals(s: Scope): Promise<Table> {
  const byId = new Map(s.people.filter(isActive).map((p) => [p.id, p]))
  const list = await unscopedPrisma.goal.findMany({ where: { orgId: s.orgId, ...idsWhere(s), completedAt: null, status: { not: "completed" }, dueDate: { lt: s.today } }, select: { employeeId: true, title: true, dueDate: true }, orderBy: { dueDate: "asc" }, take: MAX })
  return {
    title: "Past their due date", sub: "Goals not completed", action: { label: "Open goals", href: "/performance/goals" },
    head: ["Person", "Goal", "Due"],
    rows: list.flatMap((g) => { const p = byId.get(g.employeeId); return p ? [{ label: nameOf(p), tone: "bad" as const, cells: [g.title, s.show.day(g.dueDate!)] }] : [] }),
  }
}

const BY_PAGE: Record<string, (s: Scope) => Promise<Table>> = { overview: away, attendance: notCheckedIn, leave: waiting, performance: lateGoals }

/** The list for this page when a manager looks at their team, or none. */
export async function teamTables(s: Scope, page: string): Promise<Table[]> {
  const make = BY_PAGE[page]
  return !s.company && make ? [await make(s)] : []
}
