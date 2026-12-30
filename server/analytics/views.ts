import "server-only"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { insights, type Insight } from "@/lib/analytics/insights"
import { groupBy, leftIn } from "@/lib/analytics/people"
import { daysIn, monthEnd, monthStart, plusDays } from "@/lib/analytics/period"
import { pct, round, type View } from "@/lib/analytics/view"
import { UserError } from "@/lib/employee-edit"
import { unscopedPrisma } from "@/lib/prisma"
import { lopReport } from "@/server/loss-of-pay"
import { absenceRate, attendanceFacts, attendanceFigure, attendanceView, byDepartment, dailyChart, reachesToday, todayFigures, todayLists } from "@/server/analytics/attendance"
import { leaveDays } from "@/server/analytics/day-facts"
import { busiestDay, leaveView, requestCounts, total, typeChart, waitingFigure } from "@/server/analytics/leave"
import { departmentOf, idsWhere, isActive, nameOf, need, NotAllowed, type Scope } from "@/server/analytics/scope"
import { teamTables } from "@/server/analytics/team"
import { departmentChart, headcountChart, movementChart, onNotice, PEOPLE, shrinking, workforceFigures, workforceView } from "@/server/analytics/workforce"

/** What the module is still missing, shown instead of empty charts. */
export type Missing = { title: string; text: string }
export type Page = View & { insights?: Insight[]; missing?: Missing }

async function overview(s: Scope): Promise<Page> {
  const { from, to } = s.period
  const [t, { now, old }, counts, taken, away] = await Promise.all([todayLists(s), attendanceFacts(s), requestCounts(s), leaveDays(s, from, to), busiestDay(s)])
  const f = workforceFigures(s)
  const perDepartment = byDepartment(s, now)
  const workdays = (l: typeof now) => new Set(l.filter((x) => x.expected > 0).map((x) => x.day)).size
  const people = groupBy(s.people.filter(isActive), (p) => p.departmentId ?? "none")
  const days = `the ${daysIn(s.period)} days before`
  return {
    figures: [f.headcount, attendanceFigure(now, old), reachesToday(s) ? todayFigures(t)[2] : { ...todayFigures(t)[2], label: "On leave today" }, s.company && f.attrition.value !== null ? f.attrition : waitingFigure(s, counts)],
    insights: insights({
      days, attendance: { now: attendanceFigure(now, old).value, before: attendanceFigure(now, old).previous ?? null, workingDays: workdays(now), workingDaysBefore: workdays(old) },
      absence: absenceRate(now), departments: perDepartment.map((d) => ({ name: d.label, people: d.people, absence: absenceRate(d.list) })),
      requests: { now: counts.all, before: counts.old }, waiting: { late: counts.late, days: s.settings.approvalReminderDays }, away,
      exits: { now: leftIn(s.people, plusDays(s.today, -90), s.today).length, before: leftIn(s.people, plusDays(s.today, -181), plusDays(s.today, -91)).length },
      shrinking: shrinking(s),
    }),
    charts: [headcountChart(s), dailyChart(s, now), departmentChart(s), await typeChart(s, taken), movementChart(s)],
    table: {
      title: "Departments", head: ["Department", "People", "Attendance", "Days of leave", "Left"],
      rows: [...people].sort((a, b) => b[1].length - a[1].length).map(([ref, list]) => {
        const d = perDepartment.find((x) => x.ref === ref)
        const e = d?.list.reduce((n, x) => n + x.expected, 0) ?? 0, p = d?.list.reduce((n, x) => n + x.present, 0) ?? 0
        return { label: departmentOf(s, list[0]), ref, cells: [list.length, e ? `${round(pct(p, e))}%` : "–", total(taken.filter((l) => (l.person.departmentId ?? "none") === ref)), leftIn(s.people.filter((x) => (x.departmentId ?? "none") === ref), from, to).length] }
      }),
    },
    notes: [],
  }
}

const STAGES = [["INVITE_NOT_SENT", "Invite not sent"], ["INVITED", "Invited"], ["FILLING_IN", "Filling in"], ["SUBMITTED", "Sent to HR"], ["CHANGES_REQUESTED", "Changes asked"], ["READY", "Ready"], ["CONVERTED", "Became employee"]] as const

/** There is no recruitment data. What exists starts after the offer: the pre-onboarding form. */
async function recruitment(s: Scope): Promise<Page> {
  need(s.actor, "analytics.recruitment.view")
  const list = await unscopedPrisma.joiner.findMany({ where: { orgId: s.orgId, OR: [{ stage: { not: "CONVERTED" } }, { convertedAt: { gte: s.period.from, lt: plusDays(s.period.to, 1) } }] }, select: { firstName: true, lastName: true, stage: true, joiningDate: true, designation: true }, orderBy: { joiningDate: "asc" } })
  const open = list.filter((j) => j.stage !== "CONVERTED")
  const soon = open.filter((j) => j.joiningDate && j.joiningDate >= s.today && j.joiningDate <= plusDays(s.today, 30))
  const at = (...st: string[]) => list.filter((j) => st.includes(j.stage)).length
  return {
    missing: { title: "Recruitment analytics is not available yet", text: "It needs jobs, candidates and applications, which this HRMS does not record yet. Below is what we do have: people who accepted an offer and are filling in their forms." },
    figures: [
      { id: "RC-10", label: "In progress", value: open.length, unit: "people", note: "before their first day" },
      { id: "RC-10b", label: "Waiting for HR", value: at("SUBMITTED"), unit: "people", warn: at("SUBMITTED") > 0, note: "sent their form" },
      { id: "RC-10c", label: "Joining in 30 days", value: soon.length, unit: "people", note: soon[0]?.joiningDate ? `next: ${s.show.day(soon[0].joiningDate, { day: "numeric", month: "long" })}` : "nobody yet" },
    ],
    charts: [{ id: "RC-C7", title: "Pre-onboarding pipeline", sub: "People at each step now, and those who became employees in this period", kind: "stages", unit: "people", series: PEOPLE, rows: STAGES.map(([k, label]) => ({ label, count: at(k) })) }],
    table: { title: "Joining in the next 30 days", head: ["Name", "Joins on", "Job title", "Step"], rows: soon.map((j) => ({ label: `${j.firstName} ${j.lastName}`.trim(), cells: [s.show.day(j.joiningDate!), j.designation ?? "–", STAGES.find(([k]) => k === j.stage)![1]] })) },
    notes: [],
  }
}

/** There is no pay data. Loss of pay days come from the page that payroll uses, so the numbers are the same. */
async function payroll(s: Scope): Promise<Page> {
  if (!s.payroll) throw new NotAllowed("analytics.payroll.view")
  const ids = new Set(s.people.map((p) => p.id))
  const months = Array.from({ length: 6 }, (_, i) => monthStart(s.period.to, i - 5))
  const reports: Awaited<ReturnType<typeof lopReport>>["lines"][] = []
  for (const m of months) reports.push((await lopReport(s.actor, { month: m.toISOString().slice(0, 7) })).lines.filter((l) => ids.has(l.employeeId))) // one at a time: each reads a month of attendance
  const sum = (l: (typeof reports)[number], k: "lop" | "unpaidLeave" | "overBalance" | "absent" | "noCheckout" | "adjusted") => round(l.reduce((n, x) => n + x[k], 0))!
  const last = reports.at(-1)!, prev = reports.at(-2)!
  const month = (d: Date) => s.show.day(d, { month: "short", year: "2-digit" })
  return {
    missing: { title: "Payroll analytics is not available yet", text: "It needs pay runs, which this HRMS does not have. Below is what we do have: days without pay, the same as in Leave, Loss of pay." },
    figures: [
      { id: "PY-09", label: `Loss of pay days, ${month(months[5])}`, value: sum(last, "lop"), previous: sum(prev, "lop"), better: "down", unit: "days" },
      { id: "PY-09b", label: "People affected", value: last.filter((l) => l.lop > 0).length, previous: prev.filter((l) => l.lop > 0).length, unit: "people" },
      { id: "PY-09c", label: "Changed by HR", value: sum(last, "adjusted"), unit: "days", note: "added, or given back when below 0" },
    ],
    charts: [{ id: "PY-C7", title: "Loss of pay days", sub: "Per month. Days only, no money", kind: "stacked", unit: "days", series: [{ key: "leave", name: "Unpaid leave" }, { key: "over", name: "Beyond the balance" }, { key: "absent", name: "Absent" }, { key: "open", name: "No check-out" }], rows: reports.map((r, i) => ({ label: month(months[i]), leave: sum(r, "unpaidLeave"), over: sum(r, "overBalance"), absent: sum(r, "absent"), open: sum(r, "noCheckout") })) }],
    table: { title: `Departments, ${month(months[5])}`, head: ["Department", "People", "Loss of pay days"], rows: [...groupBy(last, (l) => l.department ?? "Not recorded")].map(([label, l]) => ({ label, cells: [l.length, sum(l, "lop")] })).sort((a, b) => b.cells[1] - a.cells[1]) },
    notes: ["This page shows the last 6 months, up to the end of the chosen period."],
  }
}

/** There are no reviews or ratings. Goals are real, but everybody sets their own. */
async function performance(s: Scope): Promise<Page> {
  need(s.actor, "analytics.performance.view")
  const active = new Set(s.people.filter(isActive).map((p) => p.id)), byId = new Map(s.people.map((p) => [p.id, p]))
  const goals = (await unscopedPrisma.goal.findMany({ where: { orgId: s.orgId, ...idsWhere(s) }, select: { employeeId: true, dueDate: true, completedAt: true, status: true } })).filter((g) => active.has(g.employeeId))
  const done = (g: (typeof goals)[number]) => !!g.completedAt || g.status === "completed"
  const due = goals.filter((g) => g.dueDate && g.dueDate >= s.period.from && g.dueDate <= s.period.to)
  const late = (g: (typeof goals)[number]) => !done(g) && !!g.dueDate && g.dueDate < s.today
  const having = new Set(goals.filter((g) => !done(g)).map((g) => g.employeeId))
  const rows = [...groupBy(goals, (g) => byId.get(g.employeeId)!.departmentId ?? "none")].map(([ref, l]) => ({ ref, label: departmentOf(s, byId.get(l[0].employeeId)!), done: l.filter(done).length, open: l.filter((g) => !done(g) && !late(g)).length, late: l.filter(late).length })).sort((a, b) => a.label.localeCompare(b.label))
  return {
    missing: { title: "Ratings are not available yet", text: "The app has no performance reviews. Below are goals. People set their own goals, so this is not a rating." },
    figures: [
      { id: "PF-06", label: "Goals completed", value: round(pct(due.filter(done).length, due.length)), unit: "percent", note: "of the goals due in this period", why: "No goals were due in this period" },
      { id: "PF-07", label: "Past their due date", value: goals.filter(late).length, unit: "goals", note: "still open", warn: goals.some(late) },
      { id: "PF-08", label: "People with an open goal", value: having.size, unit: "people", note: active.size ? `${Math.round((having.size / active.size) * 100)}% of people` : undefined },
    ],
    charts: [{ id: "PF-C6", title: "Goals by department", sub: "All goals of people working here", kind: "stackedRows", unit: "goals", filter: "department", series: [{ key: "done", name: "Completed" }, { key: "open", name: "On time" }, { key: "late", name: "Past due" }], rows }],
    table: { title: "Departments", head: ["Department", "Completed", "On time", "Past due"], rows: rows.map((r) => ({ label: r.label, ref: r.ref, cells: [r.done, r.open, r.late] })) },
    notes: [],
  }
}

export const VIEWS = { overview, workforce: workforceView, attendance: attendanceView, leave: leaveView, recruitment, payroll, performance } as const
export type ViewName = keyof typeof VIEWS

/** Payroll is personal even as a total, so opening it is written to the audit log. */
export async function loadView(s: Scope, name: ViewName): Promise<Page> {
  const page: Page = await VIEWS[name](s)
  const more = await teamTables(s, name)
  if (more.length) page.more = more
  if (name === "payroll") await unscopedPrisma.$transaction((tx) => audit(tx, s.actor, { action: AUDIT_ACTIONS.payAnalyticsViewed, entity: "analytics", after: { page: name } }))
  return page
}

/* ---------------- The people behind a figure ---------------- */

export type BehindRow = { id: string; name: string; department: string; detail: string }
const MAX_BEHIND = 200

export async function peopleBehind(s: Scope, what: string, on?: string): Promise<{ title: string; rows: BehindRow[]; more: number }> {
  const show = (d: Date | null) => (d ? s.show.day(d) : "")
  const { from, to } = s.period
  let title = "", list: { p: Scope["people"][number]; detail: string }[] = []
  const plain = (people: Scope["people"], detail: (p: Scope["people"][number]) => string = () => "") => people.map((p) => ({ p, detail: detail(p) }))
  // A click on a month or a day replaces the period. Anything else in the address is ignored
  const day = on && /^\d{4}-\d{2}-\d{2}$/.test(on) ? new Date(`${on}T00:00:00Z`) : null
  const span = day && what !== "absent" ? { from: monthStart(day), to: monthEnd(day) } : { from, to }

  if (what === "headcount") { title = "Working here now"; list = plain(s.people.filter(isActive), (p) => (p.joinDate ? `Joined ${show(p.joinDate)}` : "No join date")) }
  else if (what === "joined" || what === "left") {
    need(s.actor, "analytics.workforce.view")
    const joined = plain(s.people.filter((p) => p.joinDate && p.joinDate >= span.from && p.joinDate <= span.to), (p) => `Joined ${show(p.joinDate)}`)
    const left = plain(leftIn(s.people, span.from, span.to), (p) => `Left ${show(p.exitDate)}`)
    title = day ? `Joined and left, ${s.show.day(day, { month: "long", year: "numeric" })}` : what === "joined" ? "New joiners" : "Left"
    list = day ? [...joined, ...left] : what === "joined" ? joined : left
  } else if (what === "notice") {
    need(s.actor, "analytics.sensitive.view")
    title = "On notice"; list = plain(onNotice(s), (p) => (p.profile?.lastWorkingDay ? `Last day ${show(p.profile.lastWorkingDay)}` : "No last day set"))
  } else if (what === "present" || what === "notIn" || what === "onLeave") {
    need(s.actor, "analytics.attendance.view")
    const t = await todayLists(s)
    title = { present: "Present today", notIn: "Not checked in today", onLeave: "On leave today" }[what]
    list = plain(t[what], (p) => (what === "notIn" ? p.shiftTimings ?? "" : what === "present" && t.home.includes(p) ? "From home" : ""))
  } else if (what === "late" || what === "early" || what === "absent") {
    need(s.actor, "analytics.attendance.view")
    const facts = (await attendanceFacts(s)).now.filter((f) => (what === "absent" ? f.absent > 0 : f[what]) && (!day || f.day === day.getTime()))
    title = { late: "Late arrivals", early: "Early check-outs", absent: day ? `Absent on ${show(day)}` : "Absent" }[what]
    // By name, not by count: this is a list, not a ranking of people
    list = [...groupBy(facts, (f) => f.person)].map(([p, l]) => ({ p, detail: day ? (l[0].absent < 1 ? "Half a day" : "") : `${l.length} ${l.length === 1 ? "day" : "days"}` }))
  } else if (what === "waiting") {
    need(s.actor, "analytics.leave.view")
    const byId = new Map(s.people.map((p) => [p.id, p]))
    const waiting = await unscopedPrisma.leaveRequest.findMany({ where: { orgId: s.orgId, ...idsWhere(s), status: "PENDING" }, select: { employeeId: true, fromDate: true, toDate: true }, orderBy: { createdAt: "asc" } })
    title = "Leave requests waiting"; list = waiting.flatMap((w) => { const p = byId.get(w.employeeId); return p ? [{ p, detail: s.show.range(w.fromDate, w.toDate) }] : [] })
  } else throw new UserError("This list was not found")

  const rows = list.map(({ p, detail }) => ({ id: p.id, name: nameOf(p), department: departmentOf(s, p), detail }))
  if (what !== "waiting") rows.sort((a, b) => a.name.localeCompare(b.name))
  return { title, rows: rows.slice(0, MAX_BEHIND), more: Math.max(0, rows.length - MAX_BEHIND) }
}
