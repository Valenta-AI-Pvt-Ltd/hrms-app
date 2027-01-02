import "server-only"
import { averageHeadcount, employedOn, groupBy, headcountOn, joinedIn, leftIn, MIN_FOR_RATE, MIN_IN_GROUP, monthEnds, movement, steps, TENURE, topGroups, yearsHere } from "@/lib/analytics/people"
import { monthStart, plusDays, TYPES } from "@/lib/analytics/period"
import { round, type Chart, type Figure, type Row, type View } from "@/lib/analytics/view"
import { isoDay } from "@/lib/dates"
import { REASONS, type Reason } from "@/lib/general"
import { unscopedPrisma } from "@/lib/prisma"
import { departmentOf, idsWhere, isActive, locationOf, may, need, type Person, type Scope } from "@/server/analytics/scope"

export const PEOPLE = [{ key: "count", name: "People" }]
const TOO_SMALL = `Hidden: fewer than ${MIN_FOR_RATE} people. This protects their privacy.`
const monthName = (s: Scope, d: Date) => s.show.day(d, { month: "short", year: "2-digit" })

/** Resigned and still here. Nothing in the app sets the status, so the dates HR fills in count too. */
export const onNotice = (s: Scope) => s.people.filter((p) => isActive(p) && (p.status === "NOTICE_PERIOD" || (!!p.profile?.resignationDate && (!p.profile.lastWorkingDay || p.profile.lastWorkingDay >= s.today))))

/** People per group, with the id of the group for the filter. */
export function groups(people: Person[], idOf: (p: Person) => string | null, nameOf: (p: Person) => string) {
  return [...groupBy(people, (p) => idOf(p) ?? "none")].map(([ref, list]) => ({ ref, label: nameOf(list[0]), count: list.length }))
}
const twelveMonths = (s: Scope) => monthEnds(s.period.to, 12)

export function headcountChart(s: Scope): Chart {
  const start = s.settings.historyStart
  return {
    id: "WF-C3", title: "Headcount over time", sub: "People at the end of each month", kind: "line", unit: "people", series: PEOPLE,
    rows: twelveMonths(s).map((d) => ({ label: monthName(s, d), count: start && isoDay(d) < start ? null : headcountOn(s.people, d) })),
    note: start ? `Counted from ${s.show.day(start)}, when the records are complete.` : "Older months can be too low when people who left before the app was used are not in it.",
  }
}
export function movementChart(s: Scope): Chart {
  return {
    id: "WF-C4", title: "Joiners and leavers", sub: "People per month", kind: "bars", unit: "people", behind: "joined", series: [{ key: "joined", name: "Joined" }, { key: "left", name: "Left" }],
    rows: twelveMonths(s).map((d) => ({ label: monthName(s, d), ref: isoDay(monthStart(d)), joined: joinedIn(s.people, monthStart(d), d).length, left: leftIn(s.people, monthStart(d), d).length })),
  }
}
export const departmentChart = (s: Scope): Chart => ({
  id: "WF-C1", title: "People by department", sub: "Working here now", kind: s.departments.size > 6 ? "rows" : "donut", unit: "people", series: PEOPLE, filter: "department",
  rows: topGroups(groups(s.people.filter(isActive), (p) => p.departmentId, (p) => departmentOf(s, p)), s.departments.size > 6 ? 12 : 6) as Row[],
})

export function workforceFigures(s: Scope) {
  const { from, to, before } = s.period
  const m = movement(s.people, from, to), old = movement(s.people, before.from, before.to)
  const active = s.people.filter(isActive)
  const small = m.average < MIN_FOR_RATE
  const known = active.filter((p) => p.joinDate)
  const f: Record<string, Figure> = {
    headcount: { id: "WF-02", label: "Headcount", value: active.length, unit: "people", note: "working here now", behind: "headcount" },
    joined: { id: "WF-04", label: "New joiners", value: joinedIn(s.people, from, to).length, previous: joinedIn(s.people, before.from, before.to).length, unit: "people", behind: "joined" },
    left: { id: "WF-06", label: "Left", value: leftIn(s.people, from, to).length, previous: leftIn(s.people, before.from, before.to).length, unit: "people", behind: "left" },
    notice: { id: "WF-05", label: "On notice", value: onNotice(s).length, unit: "people", note: "resigned and still here", behind: "notice" },
    growth: { id: "WF-07", label: "Growth", value: round(m.growth), unit: "percent", note: `${m.before} people before, ${m.now} at the end` },
    retention: { id: "WF-08", label: "Still here", value: small ? null : round(m.retention), unit: "percent", note: "of the people at the start of the period", why: TOO_SMALL },
    attrition: { id: "WF-09", label: "Attrition, yearly rate", value: small ? null : round(m.attrition), previous: small ? null : round(old.attrition), better: "down", unit: "percent", why: TOO_SMALL },
    tenure: { id: "WF-10", label: "Average time here", value: known.length ? round(known.reduce((n, p) => n + yearsHere(p.joinDate!, s.today), 0) / known.length) : null, unit: "years", note: known.length < active.length ? `${active.length - known.length} without a join date` : "years" },
  }
  return f
}

export async function workforceView(s: Scope): Promise<View> {
  need(s.actor, "analytics.workforce.view")
  const { from, to, before } = s.period
  const sensitive = may(s.actor, "analytics.sensitive.view")
  const active = s.people.filter(isActive)
  const f = workforceFigures(s)
  const count = (label: string, list: Person[]) => ({ label, count: list.length })
  const status = { ACTIVE: "Active", ON_LEAVE: "On leave", NOTICE_PERIOD: "On notice", ON_HOLD: "On hold", SEPARATED: "Left" }
  const known = active.filter((p) => p.joinDate)

  const charts: Chart[] = [
    headcountChart(s), departmentChart(s), movementChart(s),
    { id: "WF-C5", title: "People by location", sub: "Working here now", kind: "rows", unit: "people", series: PEOPLE, filter: "location", rows: topGroups(groups(active, (p) => p.locationId, (p) => locationOf(s, p)), 10) as Row[] },
    { id: "WF-C6", title: "How long people have been here", sub: "People by years since joining", kind: "bars", unit: "people", series: PEOPLE, rows: steps(known.map((p) => yearsHere(p.joinDate!, s.today)), TENURE) },
    { id: "WF-C7", title: "Employment type", sub: "Working here now", kind: "donut", unit: "people", series: PEOPLE, rows: topGroups(groups(active, (p) => p.employmentType, (p) => TYPES[p.employmentType])) as Row[] },
    { id: "WF-C2", title: "People by status", sub: "Every record, also people who left", kind: "donut", unit: "people", series: PEOPLE, rows: topGroups(groups(s.people, (p) => p.status, (p) => status[p.status])) as Row[] },
  ]
  if (sensitive) {
    // Free text in the profile: "male", "Male " and "M" are one group
    const gender = (p: Person) => { const g = (p.gender ?? "").trim().toLowerCase(); return g === "m" || g === "male" ? "Men" : g === "f" || g === "female" ? "Women" : g ? "Other" : "Not recorded" }
    const list = topGroups([...groupBy(active, gender)].map(([label, l]) => count(label, l)))
    charts.push({ id: "WF-C8", title: "Gender", sub: "As recorded in the profile", kind: "donut", unit: "people", series: PEOPLE, rows: list as Row[], hidden: list.some((g) => g.count < MIN_IN_GROUP) ? `Hidden: a group has fewer than ${MIN_IN_GROUP} people. This protects their privacy.` : undefined })
    const exits = await unscopedPrisma.exitInterview.groupBy({ by: ["reason"], where: { orgId: s.orgId, ...idsWhere(s), draft: false, separationDate: { gte: plusDays(s.today, -365), lte: s.today } }, _count: { _all: true } })
    charts.push({ id: "EX-01", title: "Reasons for leaving", sub: "Exit interviews of the last 12 months", kind: "rows", unit: "people", series: PEOPLE, rows: topGroups(exits.map((e) => ({ label: REASONS[e.reason as Reason] ?? "Other", count: e._count._all })), 8) as Row[] })
    const bench = await unscopedPrisma.allocation.findMany({ where: { orgId: s.orgId, ...idsWhere(s), draft: false, startDate: { lte: s.today }, OR: [{ endDate: null }, { endDate: { gte: s.today } }] }, select: { status: true, employeeId: true } })
    if (bench.length) charts.push({ id: "EX-03", title: "Allocations", sub: "Current allocation of each person", kind: "donut", unit: "people", series: PEOPLE, rows: topGroups([...groupBy(bench, (b) => b.status)].map(([k, l]) => ({ label: k === "bench" ? "On the bench" : k === "part_time" ? "Part time" : "Full time", count: l.length }))) as Row[] })
  }

  const perDepartment = [...groupBy(s.people, (p) => p.departmentId ?? "none")].map(([ref, list]) => {
    const average = averageHeadcount(list, from, to), left = leftIn(list, from, to).length
    const now = list.filter(isActive).length, then = headcountOn(list, before.to)
    return { label: departmentOf(s, list[0]), ref, now, cells: [now, now - then, joinedIn(list, from, to).length, left, average < MIN_FOR_RATE ? "Too few people" : `${round((left / average) * 100)}%`] }
  }).filter((r) => r.now || r.cells[3]).sort((a, b) => b.now - a.now)

  return {
    figures: [f.headcount, f.joined, f.left, ...(sensitive ? [f.notice] : []), f.growth, f.retention, f.attrition, f.tenure],
    charts,
    table: { title: "Departments", head: ["Department", "People", "Change", "Joined", "Left", "Left, share"], rows: perDepartment },
    notes: [`${s.people.length} records in total: ${active.length} active, ${s.people.length - active.length} inactive. History uses each person's current department.`],
  }
}

/** For the insights: departments that lost people in three months. */
export function shrinking(s: Scope) {
  const from = plusDays(s.today, -91)
  return [...groupBy(s.people, (p) => p.departmentId ?? "none").values()].map((list) => ({ name: departmentOf(s, list[0]), before: list.filter((p) => employedOn(p, from)).length, now: list.filter((p) => employedOn(p, s.today)).length, joined: joinedIn(list, plusDays(from, 1), s.today).length }))
}
