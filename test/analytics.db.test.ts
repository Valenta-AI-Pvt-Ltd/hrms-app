// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import type { Asked } from "@/lib/analytics/period"
import type { View } from "@/lib/analytics/view"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

const session = vi.hoisted(() => ({ actor: null as unknown as { role: string } }))
vi.mock("@/lib/access", () => ({
  requireActor: async (_: string, roles?: string[]) => { if (roles && !roles.includes(session.actor.role)) throw Object.assign(new Error("Not allowed"), { name: "AuthError" }); return session.actor },
  isAuthError: (e: unknown) => e instanceof Error && e.name === "AuthError", isServiceError: () => false,
}))
vi.mock("@/lib/preferences", async () => {
  const { makeDisplay } = await import("@/lib/display")
  return { getDisplay: async () => makeDisplay({ timeZone: "Asia/Kolkata", dateFormat: "d MMM yyyy" } as never) }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const d = (s: string) => new Date(`${s}T00:00:00Z`)
const at = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`)
// Wednesday 17 June 2026. The period is the week of Monday 8 June; that Friday is a holiday
const now = at("2026-06-17", "11:00")
const WEEK = { period: "own", from: "2026-06-08", to: "2026-06-12" }
type Org = { id: string; slug: string }
let org: Org, stranger: Org, sandbox: Org
const who: Record<string, Actor & { employeeId: string }> = {}
const dept: Record<string, string> = {}
const leave: Record<string, string> = {}

const scope = async (k: string, asked: Asked = WEEK) => (await import("@/server/analytics/scope")).loadScope(who[k], asked, now)
const view = async (k: string, name: string, asked: Asked = WEEK) => (await import("@/server/analytics/views")).loadView(await scope(k, asked), name as "overview")
const figure = (v: View, id: string) => v.figures.find((f) => f.id === id)!
const chart = (v: View, id: string) => v.charts.find((c) => c.id === id)!
const names = (l: { firstName: string }[]) => l.map((p) => p.firstName).sort()
const behind = async (k: string, what: string, on?: string, asked: Asked = WEEK) => (await import("@/server/analytics/views")).peopleBehind(await scope(k, asked), what, on)

async function person(k: string, role: Role, more: Record<string, unknown> = {}, o = org) {
  const u = await db.user.create({ data: { orgId: o.id, email: `${k}-an-${stamp}@example.test`, name: k, role } })
  const e = await db.employee.create({ data: { orgId: o.id, userId: u.id, employeeCode: `${k}-an-${stamp}`, firstName: k, lastName: "Test", shiftTimings: "9:00 AM To 6:00 PM", joinDate: d("2025-01-06"), ...more } as never })
  who[k] = { userId: u.id, orgId: o.id, orgSlug: o.slug, role, employeeId: e.id }
}
const came = (k: string, day: string, inn: string, out?: string, status = "present") =>
  db.attendanceRecord.create({ data: { orgId: who[k].orgId, employeeId: who[k].employeeId, date: d(day), checkIn: at(day, inn), checkOut: out ? at(day, out) : null, hoursWorked: out ? (at(day, out).getTime() - at(day, inn).getTime()) / 3600000 : null, status } })
const off = (k: string, type: string, from: string, to: string, more: Record<string, unknown> = {}) =>
  db.leaveRequest.create({ data: { orgId: who[k].orgId, employeeId: who[k].employeeId, leaveTypeId: leave[type], fromDate: d(from), toDate: d(to), days: 1, status: "APPROVED", createdAt: d(from), ...more } })

describe.skipIf(!enabled)("Analytics", () => {
  beforeAll(async () => {
    org = await db.organization.create({ data: { name: "analytics", slug: `vitest-an-${stamp}` } })
    stranger = await db.organization.create({ data: { name: "stranger", slug: `vitest-an2-${stamp}` } })
    sandbox = await db.organization.create({ data: { name: "copy", slug: `vitest-an3-${stamp}`, sandboxOfId: org.id } })
    for (const k of ["Alpha", "Beta"]) dept[k] = (await db.department.create({ data: { orgId: org.id, name: k, code: k } })).id
    for (const [k, name, code] of [["annual", "Annual Leave", "AL"], ["sick", "Sick Leave", "SL"]]) leave[k] = (await db.leaveType.create({ data: { orgId: org.id, name, code, daysAllowed: 12, isPaid: true } })).id
    await db.holiday.create({ data: { orgId: org.id, date: d("2026-06-12"), name: "Founders day" } })
    await person("owner", "SUPER_ADMIN"); await person("admin", "HR_ADMIN"); await person("hrm", "HR_MANAGER")
    await person("boss", "MANAGER", { departmentId: dept.Alpha })
    await person("asha", "EMPLOYEE", { departmentId: dept.Alpha, managerId: who.boss.employeeId })
    await person("below", "EMPLOYEE", { departmentId: dept.Beta, managerId: who.asha.employeeId })
    await person("noclock", "EMPLOYEE", { departmentId: dept.Alpha, managerId: who.boss.employeeId })
    await person("gone", "EMPLOYEE", { departmentId: dept.Alpha, managerId: who.boss.employeeId, status: "SEPARATED", exitDate: d("2026-06-09") })
    await person("other", "EMPLOYEE", { departmentId: dept.Beta })
    await person("lonely", "MANAGER", { departmentId: dept.Beta })
    await person("foreign", "EMPLOYEE", {}, stranger)
    await person("madeup", "EMPLOYEE", {}, sandbox)
    // A circle in the reporting line
    await db.employee.update({ where: { id: who.boss.employeeId }, data: { managerId: who.below.employeeId } })

    await came("asha", "2026-06-08", "09:15", "18:00") // exactly the grace: not late
    await came("asha", "2026-06-09", "09:16", "17:44", "wfh") // late, and early by 16 minutes
    await came("asha", "2026-06-10", "13:30", "18:00") // half a day of leave in the morning: not late
    await off("asha", "annual", "2026-06-10", "2026-06-10", { isHalfDay: true, fromHalf: "first", days: 0.5 })
    // asha is absent on Thursday the 11th
    for (const day of ["2026-06-08", "2026-06-09", "2026-06-10", "2026-06-11"]) await came("below", day, "09:00", "18:00")
    await came("other", "2026-06-08", "09:00", "18:00")
    await came("asha", "2026-06-17", "09:00")
    await off("noclock", "sick", "2026-06-08", "2026-06-08")
    await off("other", "annual", "2026-01-30", "2026-02-03") // Friday to Tuesday
    await off("below", "annual", "2026-06-18", "2026-06-19", { status: "PENDING", createdAt: d("2026-06-10") })
  }, 90000)
  afterAll(async () => {
    const all = { where: { orgId: { in: [org.id, stranger.id, sandbox.id] } } }
    for (const t of [db.workforceSnapshot, db.attendanceRecord, db.goal, db.leaveRequest, db.leaveBalance, db.auditLog, db.leaveType, db.holiday]) await (t as typeof db.goal).deleteMany(all)
    await db.employee.updateMany({ ...all, data: { managerId: null } })
    await db.employee.deleteMany(all); await db.user.deleteMany(all); await db.department.deleteMany(all)
    await db.organization.delete({ where: { id: sandbox.id } })
    await db.organization.deleteMany({ where: { id: { in: [org.id, stranger.id] } } })
    await db.$disconnect()
  }, 90000)

  it("shows HR the company, a manager everyone below them, and others nothing", async () => {
    expect((await scope("owner")).people).toHaveLength(10)
    expect((await scope("hrm")).people).toHaveLength(10)
    expect(names((await scope("boss")).people)).toEqual(["asha", "below", "gone", "noclock"])
    expect((await scope("lonely")).people).toEqual([])
    await expect(scope("asha")).rejects.toThrow("analytics.view")
  })
  it("never lets the address widen what a manager sees", async () => {
    const beta = await scope("boss", { ...WEEK, department: dept.Beta })
    expect(names(beta.people)).toEqual(["below"])
    expect((await scope("boss", { ...WEEK, manager: who.foreign.employeeId })).people).toEqual([])
    const v = await view("boss", "workforce", { ...WEEK, department: dept.Beta })
    expect(figure(v, "WF-02").value).toBe(1)
    expect(JSON.stringify(await behind("boss", "headcount"))).not.toContain("other")
  })
  it("gives each role only its pages", async () => {
    const open = async (k: string) => { const out: string[] = []; for (const n of ["overview", "workforce", "attendance", "leave", "recruitment", "payroll", "performance"]) await view(k, n).then(() => out.push(n), (e) => { expect(e.constructor.name).toBe("NotAllowed") }); return out }
    expect(await open("owner")).toHaveLength(7)
    for (const k of ["admin", "hrm"]) expect(await open(k)).toEqual(["overview", "workforce", "attendance", "leave", "recruitment", "performance"])
    expect(await open("boss")).toEqual(["overview", "workforce", "attendance", "leave", "performance"])
    const log = await db.auditLog.findMany({ where: { orgId: org.id, action: "analytics.pay_viewed" } })
    expect(log).toHaveLength(1)
    expect(log[0].userId).toBe(who.owner.userId)
  }, 60000)

  it("counts attendance as the attendance page does", async () => {
    const v = await view("boss", "attendance")
    // asha 2.5 of 3.5, below 4 of 4. The holiday and the person who never checks in are left out
    expect(figure(v, "AT-06").value).toBe(86.7)
    // Nobody checked in before this week, so there is nothing to compare with, instead of 0%
    expect(figure(v, "AT-06").previous).toBeNull()
    expect(figure(v, "AT-04").previous).toBeUndefined()
    expect(figure(v, "AT-04").value).toBe(1)
    expect(figure(v, "AT-05").value).toBe(1)
    // A week in the past says nothing about today
    expect(v.figures.some((f) => f.id === "AT-01" || f.id === "AT-02")).toBe(false)
    expect(v.notes.join(" ")).not.toContain("Rates end yesterday")
    const live = await view("boss", "attendance", { period: "7" })
    expect(figure(live, "AT-01").value).toBe(1)
    expect(figure(live, "AT-02").value).toBe(2)
    expect(live.notes.join(" ")).toContain("Rates end yesterday")
    expect(v.notes.join(" ")).toContain("1 person does not use check-in")
    const daily = chart(v, "AT-C1").rows
    expect(daily.map((r) => r.rate)).toEqual([100, 100, 100, 50])
    expect(await behind("boss", "absent", "2026-06-11")).toMatchObject({ title: "Absent on 11 Jun 2026", rows: [{ name: "asha Test" }] })
    expect((await behind("boss", "late")).rows).toMatchObject([{ name: "asha Test", detail: "1 day" }])
  })
  it("reads the clock of any time zone, also when it changes", async () => {
    const { clockIn } = await import("@/server/analytics/day-facts")
    const { zonedParts } = await import("@/lib/dates")
    for (const zone of ["Asia/Kolkata", "Asia/Kathmandu", "Europe/London", "America/New_York", "Australia/Lord_Howe"]) {
      const read = clockIn(zone)
      for (let t = Date.UTC(2026, 2, 28); t < Date.UTC(2026, 3, 6); t += 7 * 60_000 + 13_000) { const p = zonedParts(zone, new Date(t)); if (read(new Date(t)) !== p.hour * 60 + p.minute) throw new Error(`${zone} ${new Date(t).toISOString()}`) }
    }
  })
  it("uses the late minutes that the company chose", async () => {
    const { updateOrgSettings } = await import("@/lib/settings")
    expect(await updateOrgSettings(who.admin, { lateAfterMinutes: 20 } as never)).toMatchObject({ ok: true })
    expect(figure(await view("boss", "attendance"), "AT-04").value).toBe(0)
    await updateOrgSettings(who.admin, { lateAfterMinutes: 15 } as never)
  })

  it("splits leave over the months and skips weekends", async () => {
    const rows = chart(await view("owner", "leave"), "LV-C2").rows
    expect(rows.find((r) => r.label.startsWith("Jan"))?.count).toBe(1)
    expect(rows.find((r) => r.label.startsWith("Feb"))?.count).toBe(2)
    expect(rows.at(-1)?.count).toBe(1.5)
  })
  it("does not tell a manager how much is sick leave", async () => {
    const types = async (k: string) => chart(await view(k, "leave"), "LV-C1").rows.map((r) => r.label).sort()
    expect(await types("admin")).toEqual(["Annual Leave", "Sick Leave"])
    expect(await types("boss")).toEqual(["Annual Leave", "Other leave"])
    for (const page of ["overview", "leave"]) expect(JSON.stringify(await view("boss", page))).not.toContain("Sick")
    expect(chart(await view("boss", "workforce"), "WF-C8")).toBeUndefined()
    await expect(behind("boss", "notice")).rejects.toThrow()
  })
  it("shows the requests that wait, and who asked", async () => {
    const v = await view("boss", "leave")
    expect(figure(v, "LV-03")).toMatchObject({ value: 1, warn: true })
    expect((await behind("boss", "waiting")).rows).toMatchObject([{ name: "below Test" }])
  })

  it("counts joiners and leavers, and hides rates of small groups", async () => {
    const v = await view("owner", "workforce")
    expect(figure(v, "WF-02").value).toBe(9)
    expect(figure(v, "WF-06").value).toBe(1)
    expect(figure(await view("boss", "workforce"), "WF-09")).toMatchObject({ value: null, why: expect.stringContaining("fewer than") })
    expect((await behind("owner", "left")).rows).toMatchObject([{ name: "gone Test" }])
  })
  it("shows the same loss of pay as the page for payroll", async () => {
    const { lopReport } = await import("@/server/loss-of-pay")
    const v = await view("owner", "payroll")
    const lines = (await lopReport(who.owner, { month: "2026-06" })).lines
    expect(figure(v, "PY-09").value).toBe(Math.round(lines.reduce((n, l) => n + l.lop, 0) * 10) / 10)
  })

  it("shows people their own page only", async () => {
    const { myAnalytics } = await import("@/server/analytics/me")
    const m = (await myAnalytics(who.asha, { employee: who.other.employeeId, manager: who.other.employeeId }, now))!
    expect(m.totals).toMatchObject({ home: 1, leave: 0.5 })
    expect(m.monthly.rows.at(-1)?.count).toBe(0.5)
    expect(await myAnalytics({ ...who.asha, employeeId: null }, {}, now)).toBeNull()
  })

  it("lets people pick any month from the one they joined to this one", async () => {
    const { myAnalytics } = await import("@/server/analytics/me")
    const pick = async (month?: string) => (await myAnalytics(who.asha, month ? { month } : {}, now))!
    const june = await pick()
    expect(june.period).toMatchObject({ month: "2026-06", min: "2025-01", max: "2026-06", current: true })
    const may = await pick("2026-05")
    expect(may.period).toMatchObject({ month: "2026-05", current: false })
    expect(may.days[0].date).toBe("2026-05-01")
    expect(may.days.at(-1)?.date).toBe("2026-05-31")
    expect(may.totals).toMatchObject({ home: 0, leave: 0 })
    expect((await pick("2027-01")).period.month).toBe("2026-06") // not after this month
    expect((await pick("2019-03")).period.month).toBe("2025-01") // not before joining
    expect((await pick("2026-13")).period.month).toBe("2026-06") // not a month
  })

  it("exports the page for the same people and writes it down", async () => {
    const { GET } = await import("@/app/api/export/analytics/route")
    const get = (k: string, name: string) => { session.actor = who[k]; return GET(new Request(`http://localhost/api/export/analytics?orgSlug=${org.slug}&view=${name}&period=own&from=2026-06-08&to=2026-06-12`)) }
    const res = await get("admin", "attendance")
    expect(res.status).toBe(200)
    expect(await res.text()).toContain("Late arrivals")
    expect(await db.auditLog.count({ where: { orgId: org.id, action: "export.created" } })).toBe(1)
    for (const [k, name] of [["admin", "payroll"], ["owner", "payroll"], ["admin", "constructor"], ["asha", "attendance"]]) expect((await get(k, name)).status).toBe(404)
  })
  it("lets only Super Admin and HR Admin change the settings", async () => {
    const { saveAnalyticsSettings, peopleBehindAction } = await import("@/server/actions/analytics")
    for (const [k, ok] of [["owner", true], ["admin", true], ["hrm", false], ["boss", false], ["asha", false]] as const) {
      session.actor = who[k]
      expect(await saveAnalyticsSettings(org.slug, { lateAfterMinutes: 15, historyStart: "" })).toMatchObject({ ok })
    }
    session.actor = who.asha
    expect(await peopleBehindAction(org.slug, "headcount", {})).toMatchObject({ ok: false })
    session.actor = who.admin
    expect(await saveAnalyticsSettings(org.slug, { lateAfterMinutes: 999, historyStart: "" })).toMatchObject({ ok: false })
  })

  it("keeps one set of counts per day, and none for a sandbox", async () => {
    const { runSnapshots, snapshotDay } = await import("@/server/analytics/snapshot")
    await snapshotDay(org.id, d("2026-06-09"), now); await snapshotDay(org.id, d("2026-06-09"), now)
    const rows = await db.workforceSnapshot.findMany({ where: { orgId: org.id } })
    const sum = (k: "headcount" | "left" | "present" | "onLeave") => rows.reduce((n, r) => n + r[k], 0)
    expect([sum("headcount"), sum("left"), sum("present"), sum("onLeave")]).toEqual([10, 1, 2, 0])
    await runSnapshots(now)
    expect(await db.workforceSnapshot.count({ where: { orgId: sandbox.id } })).toBe(0)
    expect(await db.workforceSnapshot.count({ where: { orgId: stranger.id } })).toBeGreaterThan(0)
  })

  it("gives a manager the lists they act on, only about their people, and HR none", async () => {
    const away = await off("noclock", "sick", "2026-06-22", "2026-06-23", { days: 2 })
    await db.goal.create({ data: { orgId: org.id, employeeId: who.asha.employeeId, title: "Finish the test plan", dueDate: d("2026-06-01") } })
    await db.goal.create({ data: { orgId: org.id, employeeId: who.other.employeeId, title: "Not of this team", dueDate: d("2026-06-01") } })
    try {
      const more = async (k: string, page: string) => (await view(k, page)).more ?? []
      const ov = await more("boss", "overview")
      expect(ov).toMatchObject([{ title: "Away in the next two weeks", rows: [{ label: "noclock Test", cells: [expect.any(String), 2] }] }])
      expect(JSON.stringify(ov)).not.toContain("Sick") // the dates, never the kind of leave
      expect(await more("boss", "leave")).toMatchObject([{ title: "Waiting for your answer", rows: [{ label: "below Test", tone: "warn", cells: [expect.any(String), 1, "7 days"] }] }])
      const notIn = (await more("boss", "attendance"))[0]
      expect(notIn.rows.map((r) => r.label).sort()).toEqual(["below Test", "noclock Test"]) // asha checked in today, gone left
      expect(notIn.rows.find((r) => r.label === "noclock Test")!.cells[1]).toBe("Never")
      expect(await more("boss", "performance")).toMatchObject([{ title: "Past their due date", rows: [{ label: "asha Test", cells: ["Finish the test plan", expect.any(String)] }] }])
      for (const page of ["overview", "attendance", "leave", "performance"]) expect(await more("admin", page)).toEqual([])
      const { csvRows } = await import("@/lib/analytics/view")
      expect(csvRows(await view("boss", "leave")).some((r) => r[0] === "Waiting for your answer" && r[1] === "below Test")).toBe(true)
    } finally {
      await db.leaveRequest.delete({ where: { id: away.id } })
      await db.goal.deleteMany({ where: { orgId: org.id } })
    }
  })
})
