import "server-only"
import { averageHeadcount, groupBy, steps, topGroups } from "@/lib/analytics/people"
import { monthEnd, monthStart, plusDays } from "@/lib/analytics/period"
import { pct, round, type Chart, type Figure, type Row, type View } from "@/lib/analytics/view"
import { DAY_MS } from "@/lib/dates"
import { WEEKDAY_NAMES } from "@/lib/holidays"
import { available, entitled } from "@/lib/leave-math"
import { leaveKind } from "@/lib/leave-fields"
import { unscopedPrisma } from "@/lib/prisma"
import { leaveDays, type LeaveDay } from "@/server/analytics/day-facts"
import { departmentOf, idsWhere, isActive, may, need, type Scope } from "@/server/analytics/scope"

const DAYS = [{ key: "count", name: "Days" }]
export const total = (l: LeaveDay[]) => round(l.reduce((n, x) => n + x.size, 0))!

/** Names of leave types. A manager does not learn from a chart how much of it is sick leave. */
async function typeNames(s: Scope) {
  const types = await unscopedPrisma.leaveType.findMany({ where: { orgId: s.orgId } })
  const all = may(s.actor, "analytics.sensitive.view")
  const names = new Map(types.map((t) => [t.id, all || !["sick", "maternity", "paternity", "bereavement"].includes(leaveKind(t)) ? t.name : "Other leave"]))
  return { types, name: (id: string) => names.get(id) ?? "Other leave" }
}
export async function typeChart(s: Scope, taken: LeaveDay[]): Promise<Chart> {
  const { name } = await typeNames(s)
  return { id: "LV-C1", title: "Leave by type", sub: "Days taken in this period", kind: "donut", unit: "days", series: DAYS, rows: topGroups([...groupBy(taken, (l) => name(l.typeId))].map(([label, l]) => ({ label, count: total(l) }))) as Row[] }
}

export async function requestCounts(s: Scope) {
  const { from, to, before } = s.period
  const where = { orgId: s.orgId, ...idsWhere(s) }
  const [made, old, waiting] = await Promise.all([
    unscopedPrisma.leaveRequest.groupBy({ by: ["status"], where: { ...where, status: { not: "CANCELLED" }, createdAt: { gte: from, lt: plusDays(to, 1) } }, _count: { _all: true } }),
    unscopedPrisma.leaveRequest.count({ where: { ...where, status: { not: "CANCELLED" }, createdAt: { gte: before.from, lt: from } } }),
    unscopedPrisma.leaveRequest.findMany({ where: { ...where, status: "PENDING" }, select: { createdAt: true } }),
  ])
  const n = (...st: string[]) => made.filter((m) => st.includes(m.status)).reduce((a, m) => a + m._count._all, 0)
  const late = waiting.filter((w) => s.now.getTime() - w.createdAt.getTime() > s.settings.approvalReminderDays * DAY_MS).length
  return { all: n("PENDING", "APPROVED", "AUTO_APPROVED", "REJECTED"), approved: n("APPROVED", "AUTO_APPROVED"), rejected: n("REJECTED"), pending: n("PENDING"), old, waiting: waiting.length, late }
}
export const waitingFigure = (s: Scope, c: { waiting: number; late: number }): Figure => ({ id: "LV-03", label: "Requests waiting", value: c.waiting, unit: "requests", warn: c.late > 0, note: c.late ? `${c.late} waited more than ${s.settings.approvalReminderDays} days` : "none is late", behind: "waiting" })

/** The coming day on which the largest part of a team is on approved leave. */
export async function busiestDay(s: Scope) {
  const ahead = await leaveDays(s, plusDays(s.today, 1), plusDays(s.today, 30))
  const size = new Map([...groupBy(s.people.filter(isActive), (p) => p.departmentId ?? "none")].map(([k, l]) => [k, l.length]))
  const best = [...groupBy(ahead, (l) => `${l.person.departmentId ?? "none"}|${l.day}`)].map(([k, l]) => ({ people: size.get(k.split("|")[0]) ?? 0, away: new Set(l.map((x) => x.person.id)).size, day: l[0].day, team: departmentOf(s, l[0].person) }))
    .filter((x) => x.people >= 10).sort((a, b) => b.away / b.people - a.away / a.people || a.day - b.day)[0]
  return best ? { ...best, day: s.show.day(new Date(best.day), { day: "numeric", month: "long" }) } : null
}

export async function leaveView(s: Scope): Promise<View> {
  need(s.actor, "analytics.leave.view")
  const { from, to, before } = s.period
  const yearFrom = monthStart(to, -11)
  const [all, counts, { types, name }, balances] = await Promise.all([
    leaveDays(s, before.from < yearFrom ? before.from : yearFrom, monthEnd(to)), requestCounts(s), typeNames(s),
    unscopedPrisma.leaveBalance.findMany({ where: { orgId: s.orgId, ...idsWhere(s), year: s.today.getUTCFullYear() } }),
  ])
  const within = (a: Date, b: Date) => all.filter((l) => l.day >= a.getTime() && l.day <= b.getTime())
  const taken = within(from, to), old = within(before.from, before.to)
  const each = (l: LeaveDay[], a: Date, b: Date) => { const n = averageHeadcount(s.people, a, b); return n ? round(total(l) / n) : null }
  const active = new Set(s.people.filter(isActive).map((p) => p.id))
  const paid = new Set(types.filter((t) => t.isPaid && t.isActive).map((t) => t.id))
  const mine = balances.filter((b) => active.has(b.employeeId) && paid.has(b.leaveTypeId))
  const given = mine.reduce((n, b) => n + entitled(b), 0), used = mine.reduce((n, b) => n + b.used, 0)
  const left = [...groupBy(mine, (b) => b.employeeId).values()].map((l) => l.reduce((n, b) => n + Math.max(0, available(b)), 0))
  const months = Array.from({ length: 12 }, (_, i) => monthStart(to, i - 11))
  const month = (d: Date) => s.show.day(d, { month: "short", year: "2-digit" })
  const departments = [...groupBy(s.people, (p) => p.departmentId ?? "none")].map(([ref, people]) => {
    const t = taken.filter((l) => (l.person.departmentId ?? "none") === ref), n = averageHeadcount(people, from, to)
    return { ref, label: departmentOf(s, people[0]), days: total(t), each: n ? round(total(t) / n) : null }
  }).filter((d) => d.each !== null)

  const charts: Chart[] = [
    { id: "LV-C2", title: "Leave over time", sub: "Days taken or approved, per month", kind: "line", unit: "days", series: DAYS, rows: months.map((m) => ({ label: month(m), count: total(within(m, monthEnd(m))) })) },
    await typeChart(s, taken),
    { id: "LV-C3", title: "Leave by department", sub: "Days per person", kind: "rows", unit: "days", series: DAYS, filter: "department", rows: departments.map((d) => ({ label: d.label, ref: d.ref, count: d.each })).sort((a, b) => b.count! - a.count!).slice(0, 12) },
    { id: "LV-C4", title: "Requests by answer", sub: "Requests made in this period", kind: "donut", unit: "requests", series: [{ key: "count", name: "Requests" }], rows: [["Approved", counts.approved], ["Waiting", counts.pending], ["Rejected", counts.rejected]].map(([label, count]) => ({ label: String(label), count: Number(count) })).filter((r) => r.count) },
    { id: "LV-C5", title: "Leave by weekday", sub: "Days of leave. Darker is more", kind: "heat", unit: "days", series: months.map((m) => ({ key: String(m.getTime()), name: month(m) })), rows: [1, 2, 3, 4, 5, 6, 0].map((w) => ({ label: WEEKDAY_NAMES[w], ...Object.fromEntries(months.map((m) => [String(m.getTime()), total(within(m, monthEnd(m)).filter((l) => new Date(l.day).getUTCDay() === w))])) })).filter((_, i) => !s.settings.weekendDays.includes([1, 2, 3, 4, 5, 6, 0][i])) },
    { id: "LV-C7", title: "Used and left, by type", sub: `Days in ${s.today.getUTCFullYear()}, paid types`, kind: "stackedRows", unit: "days", series: [{ key: "used", name: "Used" }, { key: "waiting", name: "Waiting" }, { key: "left", name: "Left" }], rows: [...groupBy(mine, (b) => name(b.leaveTypeId))].map(([label, l]) => ({ label, used: round(l.reduce((n, b) => n + b.used, 0)), waiting: round(l.reduce((n, b) => n + b.pending, 0)), left: round(l.reduce((n, b) => n + Math.max(0, available(b)), 0)) })) },
    { id: "LV-C6", title: "Days people have left", sub: "People by paid days they can still take", kind: "bars", unit: "people", series: [{ key: "count", name: "People" }], rows: steps(left, [["Under 1", 1], ["1 to 5", 6], ["6 to 10", 11], ["11 to 15", 16], ["16 and more", Infinity]]) },
  ]
  return {
    figures: [
      { id: "LV-01", label: "Requests", value: counts.all, previous: counts.old, unit: "requests" },
      { id: "LV-02", label: "Approved", value: counts.approved, unit: "requests", note: counts.all ? `${Math.round(pct(counts.approved, counts.all)!)}% of requests` : undefined },
      waitingFigure(s, counts),
      { id: "LV-04", label: "Rejected", value: counts.rejected, unit: "requests", note: counts.all ? `${Math.round(pct(counts.rejected, counts.all)!)}% of requests` : undefined },
      { id: "LV-05", label: "Days of leave", value: total(taken), previous: total(old), unit: "days" },
      { id: "LV-06", label: "Days per person", value: each(taken, from, to), previous: each(old, before.from, before.to), unit: "days", why: "Nobody worked here in this period" },
      { id: "LV-07", label: "Used this year", value: round(pct(used, given)), unit: "percent", note: "of the paid days given", why: "No leave balances yet" },
      { id: "LV-08", label: "Days left", value: left.length ? round(left.reduce((a, x) => a + x, 0) / left.length) : null, unit: "days", note: "on average per person", why: "No leave balances yet" },
    ],
    charts,
    table: { title: "Departments", head: ["Department", "Days of leave", "Days per person"], rows: departments.sort((a, b) => a.label.localeCompare(b.label)).map((d) => ({ label: d.label, ref: d.ref, cells: [d.days, d.each] })) },
    notes: mine.length && left.length < active.size ? [`${active.size - left.length} ${active.size - left.length === 1 ? "person has" : "people have"} no leave balance yet. It is made the first time they open Leave.`] : [],
  }
}
