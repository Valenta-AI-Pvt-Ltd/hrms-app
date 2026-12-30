import "server-only"
import { groupBy } from "@/lib/analytics/people"
import { daysIn } from "@/lib/analytics/period"
import { pct, round, type Chart, type Figure, type Row, type View } from "@/lib/analytics/view"
import { DAY_MS, isoDay, mondayOf } from "@/lib/dates"
import { dayOff, WEEKDAY_NAMES } from "@/lib/holidays"
import { onLeaveTodayWhere } from "@/lib/leave-today"
import { unscopedPrisma } from "@/lib/prisma"
import { add, dayFacts, decided, leaveDays, type DayFact } from "@/server/analytics/day-facts"
import { calendars, departmentOf, idsWhere, isActive, need, type Scope } from "@/server/analytics/scope"

const RATE = [{ key: "rate", name: "Attendance" }]
const rate = (facts: DayFact[]) => { const t = add(facts); return pct(t.present, t.expected) }

/** Today, by the same rules as the Employees page, so both show the same numbers. */
export async function todayLists(s: Scope) {
  const active = s.people.filter(isActive)
  const ids = idsWhere(s)
  const [records, leaves, ctxOf] = await Promise.all([
    unscopedPrisma.attendanceRecord.findMany({ where: { orgId: s.orgId, ...ids, date: s.today, checkIn: { not: null } }, select: { employeeId: true, status: true } }),
    unscopedPrisma.leaveRequest.findMany({ where: { ...onLeaveTodayWhere(s.orgId, s.today), ...ids }, select: { employeeId: true } }),
    calendars(s, s.today, s.today),
  ])
  const inn = new Set(records.map((r) => r.employeeId)), home = new Set(records.filter((r) => r.status === "wfh").map((r) => r.employeeId)), away = new Set(leaves.map((l) => l.employeeId))
  const off = active.map((p) => dayOff(ctxOf(p), s.today))
  return {
    present: active.filter((p) => inn.has(p.id)), home: active.filter((p) => home.has(p.id)), onLeave: active.filter((p) => away.has(p.id)),
    notIn: active.filter((p, i) => !off[i] && !inn.has(p.id) && !away.has(p.id)),
    dayOff: active.length > 0 && off.every(Boolean) ? off.map((o) => (o?.kind === "holiday" ? o.name : "Weekend"))[0] : null,
    active,
  }
}
/** Whether the period reaches today: only then do figures about today belong on the page. */
export const reachesToday = (s: Scope) => s.period.to.getTime() >= s.today.getTime()

export function todayFigures(t: Awaited<ReturnType<typeof todayLists>>): Figure[] {
  const share = (n: number, all: number, of: string) => (all ? `${Math.round((n / all) * 100)}% of ${of}` : undefined)
  return [
    { id: "AT-01", label: "Present", value: t.present.length, unit: "people", note: share(t.present.length, t.active.length, "people"), behind: "present" },
    { id: "AT-02", label: "Not checked in", value: t.notIn.length, unit: "people", note: t.notIn.length ? "expected today, no check-in yet" : "everyone is in", warn: t.notIn.length > 0, behind: "notIn" },
    { id: "AT-03", label: "On leave", value: t.onLeave.length, unit: "people", note: share(t.onLeave.length, t.active.length, "people"), behind: "onLeave" },
    { id: "EX-02", label: "Working from home", value: t.home.length, unit: "people", note: share(t.home.length, t.present.length, "those present") },
  ]
}

/** Days for a short period, weeks for a longer one. */
export function buckets(s: Scope) {
  const weekly = daysIn(s.period) > 45
  return {
    weekly,
    keyOf: (day: number) => (weekly ? mondayOf(new Date(day)).getTime() : day),
    label: (key: number) => s.show.day(new Date(key), { day: "numeric", month: "short" }),
  }
}
const inOrder = (m: Map<number, DayFact[]>) => [...m].sort((a, b) => a[0] - b[0])

export function dailyChart(s: Scope, facts: DayFact[]): Chart {
  const b = buckets(s)
  const rows = inOrder(groupBy(facts.filter((f) => f.expected > 0), (f) => b.keyOf(f.day))).map(([k, list]) => ({ label: b.label(k), ref: b.weekly ? undefined : isoDay(new Date(k)), rate: round(rate(list)) }))
  const low = Math.min(100, ...rows.map((r) => r.rate ?? 100))
  return { id: "AT-C1", title: b.weekly ? "Attendance per week" : "Daily attendance", sub: "People present out of people expected", kind: "line", unit: "percent", series: RATE, rows, behind: b.weekly ? undefined : "absent", scale: [Math.max(0, Math.floor((low - 5) / 10) * 10), 100] }
}

export async function attendanceFacts(s: Scope) {
  const { from, to, before } = s.period
  const { facts, notTracked } = await dayFacts(s, before.from, to)
  const now = decided(s, facts.filter((f) => f.day >= from.getTime())), old = facts.filter((f) => f.day < from.getTime())
  return { now, old, notTracked }
}
export const attendanceFigure = (now: DayFact[], old: DayFact[]): Figure => ({ id: "AT-06", label: "Attendance", value: round(rate(now)), previous: round(rate(old)), better: "up", unit: "percent", why: "No working days in this period" })
/** Absences per 100 expected days. */
export const absenceRate = (facts: DayFact[]) => { const t = add(facts); return pct(t.absent, t.expected) }
export const byDepartment = (s: Scope, facts: DayFact[]) => [...groupBy(facts, (f) => f.person.departmentId ?? "none")].map(([ref, list]) => ({ ref, label: departmentOf(s, list[0].person), list, people: new Set(list.map((f) => f.person.id)).size }))

export async function attendanceView(s: Scope): Promise<View> {
  need(s.actor, "analytics.attendance.view")
  const [{ now, old, notTracked }, t] = await Promise.all([attendanceFacts(s), todayLists(s)])
  const hours = (l: DayFact[]) => { const h = l.flatMap((f) => (f.hours === null ? [] : [f.hours])); return h.length ? round(h.reduce((a, x) => a + x, 0) / h.length) : null }
  const n = (l: DayFact[], k: "late" | "early") => l.filter((f) => f[k]).length
  const extra = (l: DayFact[]) => round(l.reduce((a, f) => a + f.extra, 0))!
  // Without check-ins in the days before there is nothing to compare with
  const earlier = (v: number) => (old.some((f) => f.checkedIn) ? v : undefined)
  const perDay = (l: DayFact[]) => { const d = groupBy(l.filter((f) => f.expected > 0), (f) => f.day); return d.size ? round([...d.values()].reduce((a, x) => a + add(x).present, 0) / d.size) : null }
  const grace = s.settings.lateAfterMinutes
  const b = buckets(s)
  const per = <T extends Row>(make: (list: DayFact[], key: number) => T) => inOrder(groupBy(now.filter((f) => f.expected > 0 || f.checkedIn), (f) => b.keyOf(f.day))).map(([k, list]) => ({ ...make(list, k), label: b.label(k) }))
  const all = add(now), home = now.filter((f) => f.home).reduce((a, f) => a + f.present, 0)
  const { from } = s.period
  const away = (await leaveDays(s, from, new Date(s.today.getTime() - DAY_MS))).filter((l) => l.day <= s.period.to.getTime())
  const tracked = new Set(now.map((f) => f.person.id))
  const leaveBy = groupBy(away.filter((l) => tracked.has(l.person.id)), (l) => b.keyOf(l.day))
  const onLeave = [...leaveBy.values()].flat().reduce((a, l) => a + l.size, 0)
  const H = [["Under 4", 4], ["4 to 6", 6], ["6 to 8", 8], ["8 to 9", 9], ["9 to 10", 10], ["10 and more", Infinity]] as const
  const weeks = [...groupBy(now.filter((f) => f.expected > 0), (f) => mondayOf(new Date(f.day)).getTime())].sort((x, y) => x[0] - y[0]).slice(-26)
  const departments = byDepartment(s, now)

  const charts: Chart[] = [
    dailyChart(s, now),
    { id: "AT-C2", title: "Present, on leave and absent", sub: "Days of work, half days as 0.5", kind: "stacked", unit: "days", series: [{ key: "present", name: "Present" }, { key: "leave", name: "On leave" }, { key: "absent", name: "Absent" }], rows: per((l, k) => { const x = add(l); return { label: "", present: round(x.present), leave: round((leaveBy.get(k) ?? []).reduce((a, v) => a + v.size, 0)), absent: round(x.absent) } }) },
    { id: "AT-C3", title: "Attendance by department", sub: "Lowest first", kind: "rows", unit: "percent", series: RATE, filter: "department", rows: departments.map((d) => ({ label: d.label, ref: d.ref, rate: round(rate(d.list)) })).filter((d) => d.rate !== null).sort((x, y) => x.rate! - y.rate!).slice(0, 12) },
    { id: "AT-C4", title: "Attendance by weekday", sub: "Each column is a week. Darker is higher", kind: "heat", unit: "percent", series: weeks.map(([k]) => ({ key: String(k), name: s.show.day(new Date(k), { day: "numeric", month: "short" }) })), rows: [1, 2, 3, 4, 5, 6, 0].map((w) => ({ label: WEEKDAY_NAMES[w], ...Object.fromEntries(weeks.map(([k, list]) => [String(k), round(rate(list.filter((f) => new Date(f.day).getUTCDay() === w)))])) })).filter((r) => weeks.some(([k]) => (r as Row)[String(k)] !== null)) },
    { id: "AT-C5", title: "Late arrivals over time", sub: `Per 100 check-ins, more than ${grace} minutes after the shift starts`, kind: "line", unit: "checkins", series: [{ key: "late", name: "Late" }], rows: per((l) => ({ label: "", late: round(pct(n(l, "late"), l.filter((f) => f.checkedIn).length)) })) },
    { id: "AT-C6", title: "How the days were spent", sub: "Days of work in this period", kind: "donut", unit: "days", series: [{ key: "count", name: "Days" }], rows: [["Office", all.present - home], ["Home", home], ["On leave", onLeave], ["Absent", all.absent]].map(([label, c]) => ({ label: label as string, count: round(c as number) })).filter((r) => r.count) },
    { id: "AT-C7", title: "Hours worked per day", sub: "From check-in to check-out, breaks included", kind: "bars", unit: "days", series: [{ key: "count", name: "Days" }], rows: H.map(([label, max], i) => ({ label, count: now.filter((f) => f.hours !== null && f.hours < max && f.hours >= (i ? H[i - 1][1] : 0)).length })) },
    { id: "AT-C8", title: "Extra hours over time", sub: "Hours above the length of the shift. Not approved overtime", kind: "area", unit: "hours", series: [{ key: "extra", name: "Extra hours" }], rows: per((l) => ({ label: "", extra: extra(l) })) },
  ]
  return {
    figures: [
      ...(reachesToday(s) ? todayFigures(t) : []),
      attendanceFigure(now, old),
      { id: "AT-07", label: "Average hours", value: hours(now), previous: hours(old), unit: "hours", why: "No check-outs in this period" },
      { id: "AT-04", label: "Late arrivals", value: n(now, "late"), previous: earlier(n(old, "late")), better: "down", unit: "checkins", behind: "late" },
      { id: "AT-05", label: "Early check-outs", value: n(now, "early"), previous: earlier(n(old, "early")), better: "down", unit: "checkins", behind: "early" },
      { id: "AT-08", label: "Extra hours", value: extra(now), previous: earlier(extra(old)), unit: "hours", note: "above the shift" },
      { id: "AT-10", label: "Present on a working day", value: perDay(now), previous: perDay(old), unit: "people", why: "No working days in this period" },
    ],
    charts,
    table: { title: "Departments", head: ["Department", "Attendance", "Absences per 100 days", "Late arrivals", "Average hours"], rows: departments.sort((x, y) => x.label.localeCompare(y.label)).map((d) => ({ label: d.label, ref: d.ref, cells: [rate(d.list) === null ? "–" : `${round(rate(d.list))}%`, round(absenceRate(d.list)), n(d.list, "late"), hours(d.list)] })) },
    notes: [
      ...(t.dayOff && reachesToday(s) ? [t.dayOff === "Weekend" ? "Today is a day off." : `Today is a day off: ${t.dayOff}.`] : []),
      ...(notTracked.length ? [`${notTracked.length} ${notTracked.length === 1 ? "person does" : "people do"} not use check-in and ${notTracked.length === 1 ? "is" : "are"} not counted in the period.`] : []),
      ...(reachesToday(s) ? ["Rates end yesterday, because today is not over."] : []),
    ],
  }
}
