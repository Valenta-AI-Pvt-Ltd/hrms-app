// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import type { Metric, StoredForecast } from "@/lib/forecast/types"
import type { Asked } from "@/lib/analytics/period"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

const session = vi.hoisted(() => ({ actor: null as unknown as { role: string }, later: [] as (() => unknown)[] }))
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (f: () => unknown) => { session.later.push(f) } }))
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
const now = new Date("2026-06-17T11:00:00+05:30") // a Wednesday
const DAY = 86_400_000
type Org = { id: string; slug: string }
let org: Org, stranger: Org, sandbox: Org
const who: Record<string, Actor & { employeeId: string }> = {}
const dept: Record<string, string> = {}
let annual = "", n = 0

const make = () => import("@/server/forecasting/make")
const load = () => import("@/server/forecasting/load")
const see = async (k: string, asked: Asked = {}) => (await load()).loadWho(who[k], asked, now)
const page = async (k: string, metric: Metric, asked: Asked = {}, id?: string) => (await load()).metricPage(await see(k, asked), metric, id)
const refused = async (p: Promise<unknown>) => { const { NotAllowed } = await import("@/server/analytics/scope"); await expect(p).rejects.toBeInstanceOf(NotAllowed) }
async function runNow(o = org, at = now) {
  const { queueRun, workOn } = await make()
  const id = (await queueRun(o.id, null))!
  expect(await workOn(id, at)).toBe(true)
  return id
}
const row = (runId: string, metric: string, scope: string) => db.forecast.findFirst({ where: { runId, metric, scope } })
const result = async (runId: string, metric: string, scope: string) => (await row(runId, metric, scope))!.result as unknown as StoredForecast

async function login(k: string, role: Role, o = org, more: Record<string, unknown> = {}) {
  const u = await db.user.create({ data: { orgId: o.id, email: `${k}-fc-${stamp}@example.test`, name: k, role } })
  const e = await db.employee.create({ data: { orgId: o.id, userId: u.id, employeeCode: `${k}-fc-${stamp}`, firstName: k, lastName: "Test", joinDate: d("2023-01-02"), ...more } as never })
  who[k] = { userId: u.id, orgId: o.id, orgSlug: o.slug, role, employeeId: e.id }
}
const staff = (o: Org, more: Record<string, unknown> = {}) => ({ id: `fc-${stamp}-${n}`, userId: `fcu-${stamp}-${n}`, orgId: o.id, employeeCode: `fc-${stamp}-${n++}`, firstName: "Person", lastName: String(n), joinDate: d("2023-01-02"), ...more })

async function hire(list: ReturnType<typeof staff>[]) {
  await db.user.createMany({ data: list.map((p) => ({ id: p.userId, orgId: p.orgId, email: `${p.userId}@example.test`, name: "Person", role: "EMPLOYEE" as const })) })
  await db.employee.createMany({ data: list as never })
}

describe.skipIf(!enabled)("Forecasting", () => {
  beforeAll(async () => {
    org = await db.organization.create({ data: { name: "forecast", slug: `vitest-fc-${stamp}` } })
    stranger = await db.organization.create({ data: { name: "stranger", slug: `vitest-fc2-${stamp}` } })
    sandbox = await db.organization.create({ data: { name: "copy", slug: `vitest-fc3-${stamp}`, sandboxOfId: org.id } })
    for (const k of ["Big", "Middle", "Small"]) dept[k] = (await db.department.create({ data: { orgId: org.id, name: k, code: k } })).id
    annual = (await db.leaveType.create({ data: { orgId: org.id, name: "Annual Leave", code: "AL", daysAllowed: 12, isPaid: true } })).id
    await login("sa", "SUPER_ADMIN"); await login("ha", "HR_ADMIN"); await login("hm", "HR_MANAGER")
    await login("lead", "MANAGER", org, { departmentId: dept.Big }); await login("other", "MANAGER", org, { departmentId: dept.Middle }); await login("tiny", "MANAGER"); await login("emp", "EMPLOYEE")
    await login("away", "SUPER_ADMIN", stranger)
    const big = Array.from({ length: 30 }, () => staff(org, { departmentId: dept.Big, managerId: who.lead.employeeId }))
    const middle = Array.from({ length: 14 }, () => staff(org, { departmentId: dept.Middle, managerId: who.other.employeeId }))
    const small = Array.from({ length: 4 }, () => staff(org, { departmentId: dept.Small, managerId: who.tiny.employeeId }))
    // Two people leave and three join each month for three years
    const moved = Array.from({ length: 36 }, (_, i) => new Date(Date.UTC(2023, 5 + i, 10))).flatMap((m) => [
      ...Array.from({ length: 2 }, () => staff(org, { departmentId: dept.Big, exitDate: m, status: "SEPARATED" })),
      ...Array.from({ length: 3 }, () => staff(org, { departmentId: dept.Big, joinDate: m })),
    ])
    await hire([...big, ...middle, ...small, ...moved])
    // Attendance for 20 weeks. On Fridays every fourth person is missing. 1 May is a holiday
    await db.holiday.createMany({ data: [{ orgId: org.id, date: d("2026-05-01"), name: "Labour Day" }, { orgId: org.id, date: d("2026-06-25"), name: "Festival" }] })
    const records: { orgId: string; employeeId: string; date: Date; checkIn: Date; checkOut: Date; hoursWorked: number; status: string }[] = []
    for (let t = d("2026-01-26").getTime(); t < d("2026-06-17").getTime(); t += DAY) {
      const day = new Date(t), w = day.getUTCDay()
      if (w === 0 || w === 6 || t === d("2026-05-01").getTime()) continue
      ;[...big, ...middle].forEach((p, i) => { if (w !== 5 || i % 4) records.push({ orgId: org.id, employeeId: p.id, date: day, checkIn: new Date(t + 4 * 3_600_000), checkOut: new Date(t + 13 * 3_600_000), hoursWorked: 9, status: "present" }) })
    }
    await db.attendanceRecord.createMany({ data: records as never })
    // Every week three people of Big take a day; next week two are approved and one only asked
    const monday = d("2026-06-15").getTime()
    const asks = Array.from({ length: 60 }, (_, i) => i + 1).flatMap((w) => [0, 1, 2].map((i) => ({ p: big[(w + i) % 30].id, day: new Date(monday - w * 7 * DAY + DAY), status: "APPROVED" })))
    asks.push({ p: big[0].id, day: new Date(monday + 8 * DAY), status: "APPROVED" }, { p: big[1].id, day: new Date(monday + 8 * DAY), status: "APPROVED" }, { p: big[2].id, day: new Date(monday + 8 * DAY), status: "PENDING" })
    await db.leaveRequest.createMany({ data: asks.map((a) => ({ orgId: org.id, employeeId: a.p, leaveTypeId: annual, fromDate: a.day, toDate: a.day, days: 1, status: a.status })) as never })
    await db.joiner.create({ data: { orgId: org.id, firstName: "New", lastName: "One", personalEmail: `new-fc-${stamp}@example.test`, joiningDate: d("2026-07-06"), reportingManagerId: who.lead.employeeId, createdById: who.ha.userId } as never })
  }, 90_000)
  afterAll(async () => {
    const all = { where: { orgId: { in: [org.id, stranger.id, sandbox.id] } } }
    for (const t of [db.forecastRun, db.forecastScenario, db.attendanceRecord, db.leaveRequest, db.joiner, db.auditLog, db.leaveType, db.holiday, db.employeeProfile]) await (t as unknown as typeof db.goal).deleteMany(all)
    await db.employee.updateMany({ ...all, data: { managerId: null } })
    await db.employee.deleteMany(all); await db.user.deleteMany(all); await db.department.deleteMany(all)
    await db.organization.delete({ where: { id: sandbox.id } })
    await db.organization.deleteMany({ where: { id: { in: [org.id, stranger.id] } } })
    await db.$disconnect()
  }, 90_000)

  it("asks since when the records are complete before it forecasts people", async () => {
    const run = await runNow()
    expect(await row(run, "headcount", "company")).toMatchObject({ status: "CONFIRM", result: null })
    expect(await row(run, "attrition", "company")).toMatchObject({ status: "CONFIRM" })
    expect((await row(run, "attendance", "company"))!.status).toBe("READY") // does not need it
    const { saveAnalyticsSettings } = await import("@/server/actions/analytics")
    session.actor = who.sa
    expect(await saveAnalyticsSettings(org.slug, { lateAfterMinutes: 10, historyStart: "2023-01-01" })).toMatchObject({ ok: true })
  })

  it("forecasts the company, departments and teams that are large enough, and nobody else", async () => {
    const run = await runNow()
    const all = await db.forecast.findMany({ where: { runId: run } })
    const scopes = (m: string) => all.filter((f) => f.metric === m).map((f) => f.scope).sort()
    const [big, middle, lead, other] = [`dept:${dept.Big}`, `dept:${dept.Middle}`, `team:${who.lead.employeeId}`, `team:${who.other.employeeId}`]
    for (const m of ["headcount", "attendance", "leave"]) expect(scopes(m)).toEqual(["company", big, middle, lead, other].sort())
    expect(scopes("attrition")).toEqual(["company", big].sort()) // never a team, never a department of under 25
    // No names or ids of people in what is stored
    expect(JSON.stringify(all.map((f) => f.result))).not.toMatch(/Person|fc-\d/)
  })

  it("uses the real numbers and carries them on", async () => {
    const run = (await db.forecastRun.findFirstOrThrow({ where: { orgId: org.id }, orderBy: { createdAt: "desc" } })).id
    const head = await result(run, "headcount", `dept:${dept.Big}`)
    // 31 with the lead, 72 who left over the time, three more and two fewer each month. The unfinished month is left out
    expect(head.actual.at(-1)).toEqual({ day: "2026-05-31", value: 31 + 36 * 3 })
    expect(head.ahead.map((a) => a.day).slice(0, 2)).toEqual(["2026-06-30", "2026-07-31"])
    expect(head.ahead).toHaveLength(12)
    expect(head.ahead[5].value).toBeGreaterThan(139)
    for (const a of head.ahead) { expect(a.low95).toBeLessThanOrEqual(a.low80); expect(a.low80).toBeLessThanOrEqual(a.value); expect(a.value).toBeLessThanOrEqual(a.high80); expect(a.high80).toBeLessThanOrEqual(a.high95) }
    // Joined minus left is the change of the headcount
    head.ahead.forEach((a, i) => expect(head.extra!.joined[i] - head.extra!.left[i]).toBeCloseTo(a.value - (i ? head.ahead[i - 1].value : head.actual.at(-1)!.value), 0))
    const left = await result(run, "attrition", "company")
    expect(new Set(left.actual.slice(-30).map((p) => p.value))).toEqual(new Set([2]))
    expect(left.ahead[0].value).toBeCloseTo(2, 0)
    const came = await result(run, "attendance", "company")
    expect(came.season).toBe(5)
    expect(came.actual.some((p) => p.day === "2026-05-01")).toBe(false) // a holiday is not shown as a real number
    expect(came.ahead.some((p) => p.day === "2026-06-25")).toBe(false)
    expect(came.planned).toEqual([{ day: "2026-06-25", value: 0, label: "Festival" }])
    const on = (w: number) => came.ahead.find((p) => d(p.day).getUTCDay() === w)!.value
    expect(on(5)).toBeLessThan(on(3) - 15)
    expect(came.ahead.every((p) => p.high95 <= 100)).toBe(true)
    const leave = await result(run, "leave", "company")
    expect(leave.actual.at(-1)).toEqual({ day: "2026-06-08", value: 3 }) // this week is not over
    expect(leave.planned).toEqual([{ day: "2026-06-22", value: 2, label: "2 days approved already" }]) // not the one that only waits
  })

  it("shows planned joiners to the manager, and last working days only to HR", async () => {
    const p = await db.employee.findFirstOrThrow({ where: { orgId: org.id, managerId: who.lead.employeeId, exitDate: null } })
    await db.employeeProfile.create({ data: { orgId: org.id, employeeId: p.id, lastWorkingDay: d("2026-07-20") } as never })
    const run = await runNow()
    expect((await result(run, "headcount", "company")).planned).toEqual([{ day: "2026-07-31", value: 0, label: "1 joining, 1 with a last working day" }])
    expect((await result(run, "headcount", `team:${who.lead.employeeId}`)).planned).toEqual([{ day: "2026-07-31", value: 1, label: "1 joining" }])
  })

  it("gives each role only its own groups and kinds", async () => {
    expect((await see("hm")).groups.map((g) => g.name)).toEqual(["Whole company", "Big", "Middle"])
    expect((await see("hm")).small).toEqual(["Small"])
    expect((await page("hm", "headcount")).departments.map((x) => x.name)).toEqual(["Big", "Middle"])
    const mine = await page("lead", "headcount")
    expect(mine.forecast!.scope).toBe(`team:${who.lead.employeeId}`)
    expect(mine.departments).toEqual([])
    // Asking for a department changes nothing for a manager
    expect((await page("lead", "attendance", { department: dept.Middle })).forecast!.scope).toBe(`team:${who.lead.employeeId}`)
    await refused(page("lead", "attrition"))
    await refused(see("emp"))
    const { scenarios, accuracy, history, overview } = await load()
    await refused(scenarios(await see("lead"))); await refused(accuracy(await see("lead")))
    expect((await overview(await see("lead"))).map((o) => o.metric)).toEqual(["headcount", "attendance", "leave"])
    expect((await page("tiny", "headcount")).tooSmall).toMatch(/at least 10/)
    expect((await page("sa", "attrition", { department: dept.Middle })).tooSmall).toMatch(/at least 25/)
    const seen = await history(await see("lead"), {})
    expect(seen.rows.length).toBeGreaterThan(0)
    expect(seen.rows.every((r) => r.scope === "Your team" && r.metric !== "attrition")).toBe(true)
    expect((await history(await see("lead"), { metric: "attrition" })).rows.some((r) => r.metric === "attrition")).toBe(false)
    expect((await history(await see("ha"), { metric: "attrition" })).rows.every((r) => r.metric === "attrition")).toBe(true)
    expect((await history(await see("away"), {})).rows).toHaveLength(0)
  })

  it("does not open a forecast of somebody else by its id", async () => {
    const id = async (metric: string, scope: string) => (await db.forecast.findFirstOrThrow({ where: { orgId: org.id, metric, scope } })).id
    const { openForecast } = await load()
    const own = await id("leave", `team:${who.lead.employeeId}`)
    expect((await openForecast(await see("lead"), own)).id).toBe(own)
    await refused(openForecast(await see("lead"), await id("leave", `team:${who.other.employeeId}`)))
    await refused(openForecast(await see("lead"), await id("leave", "company")))
    await refused(openForecast(await see("lead"), await id("attrition", `dept:${dept.Big}`)))
    await refused(openForecast(await see("away"), await id("leave", "company")))
    await refused(page("sa", "headcount", {}, await id("leave", "company")))
    const { GET } = await import("@/app/api/export/forecast/route")
    const get = async (k: string, f: string) => { session.actor = who[k]; return GET(new Request(`http://x/api/export/forecast?orgSlug=${org.slug}&id=${f}`)) }
    expect((await get("lead", await id("leave", "company"))).status).toBe(404)
    expect((await get("emp", own)).status).toBe(404)
    const file = await get("lead", (await db.forecast.findFirstOrThrow({ where: { orgId: org.id, metric: "leave", status: "READY", scope: `team:${who.lead.employeeId}` } })).id)
    expect(file.status).toBe(200)
    expect(await file.text()).toMatch(/Actual,2026-06-08,3,[\s\S]*Forecast,2026-06-15,/)
    expect(await db.auditLog.count({ where: { orgId: org.id, action: "export.created" } })).toBe(1)
  })

  it("compares an older forecast with what happened later", async () => {
    const early = await runNow(org, new Date("2026-04-08T11:00:00+05:30"))
    await db.forecastRun.update({ where: { id: early }, data: { createdAt: new Date("2026-04-08T05:30:00Z") } })
    await db.forecast.updateMany({ where: { runId: early }, data: { createdAt: new Date("2026-04-08T05:30:00Z") } })
    const old = (await row(early, "headcount", "company"))!
    expect((old.result as unknown as StoredForecast).actual.at(-1)!.day).toBe("2026-03-31") // nothing from its future
    const p = await page("sa", "headcount", {}, old.id)
    expect(p.past).toBe(true)
    expect(p.later.map((l) => l.day)).toEqual(["2026-04-30", "2026-05-31"])
    const { accuracy, history } = await load()
    const checked = (await accuracy(await see("hm"))).find((x) => x.metric === "headcount")!
    expect(checked).toMatchObject({ seen: 2, worse: false })
    expect(checked.inside).toBeGreaterThan(0)
    // History comes a few runs at a time: read on until the old run turns up
    const all = []
    for (let before: string | undefined, more = true; more;) { const h = await history(await see("sa"), { metric: "headcount", before }); all.push(...h.rows); more = h.older > 0 && h.rows.length > 0; before = h.rows.at(-1)?.run }
    expect(all.find((r) => r.id === old.id)).toMatchObject({ seen: 2 })
  })

  it("lets only Super Admin and HR Admin run it, one at a time and at most ten a day", async () => {
    const { startForecast } = await import("@/server/actions/forecasting")
    const as = (k: string) => { session.actor = who[k]; return startForecast(org.slug) }
    for (const k of ["hm", "lead", "emp"]) expect(await as(k)).toMatchObject({ ok: false, message: "You do not have permission to do this" })
    const before = await db.forecastRun.count({ where: { orgId: org.id } })
    const both = await Promise.all([as("ha"), as("ha")])
    expect(both.every((r) => r.ok)).toBe(true)
    expect(await db.forecastRun.count({ where: { orgId: org.id } })).toBe(before + 1)
    expect(await db.auditLog.count({ where: { orgId: org.id, action: "forecast.started" } })).toBe(1)
    // The second press offers to work on the same run; only one of them does
    const worked = await Promise.all(session.later.splice(0).map((f) => f()))
    expect(worked.filter(Boolean)).toHaveLength(1)
    expect(await db.forecastRun.findFirst({ where: { orgId: org.id, startedById: who.ha.userId } })).toMatchObject({ status: "READY", activeKey: null })
    await db.forecastRun.createMany({ data: Array.from({ length: 9 }, () => ({ orgId: org.id, status: "FAILED", startedById: who.ha.userId })) })
    expect(await as("ha")).toMatchObject({ ok: false, message: expect.stringMatching(/10 times a day/) })
  }, 60_000)

  it("frees a run that was stopped halfway and stores nothing from it", async () => {
    const { freeStuck, queueRun, workOn } = await make()
    const id = (await queueRun(org.id, null))!
    expect(await queueRun(org.id, null)).toBeNull()
    await db.forecastRun.update({ where: { id }, data: { status: "RUNNING", startedAt: new Date(Date.now() - 20 * 60_000) } })
    await freeStuck(org.id)
    expect(await db.forecastRun.findUnique({ where: { id } })).toMatchObject({ status: "FAILED", activeKey: null })
    expect(await workOn(id)).toBe(false)
    expect(await db.forecast.count({ where: { runId: id } })).toBe(0)
  })

  it("the schedule makes them once a week, leaves sandboxes out and is protected", async () => {
    await hire([staff(sandbox)])
    const { runDue } = await make()
    await db.forecastRun.updateMany({ where: { orgId: org.id }, data: { createdAt: new Date(now.getTime() - 8 * DAY) } })
    const count = (o: Org) => db.forecastRun.count({ where: { orgId: o.id, startedById: null, createdAt: { gt: new Date(now.getTime() - DAY) } } })
    await runDue(now)
    expect([await count(org), await count(stranger), await count(sandbox)]).toEqual([1, 1, 0])
    await runDue(now)
    expect(await count(org)).toBe(1)
    const few = await db.forecast.findFirstOrThrow({ where: { orgId: stranger.id, metric: "attendance" } })
    expect(few).toMatchObject({ status: "NOT_ENOUGH", result: null })
    expect(few.message).toMatch(/0 of the 60 working days/)
    const { GET } = await import("@/app/api/cron/forecasts/route")
    vi.stubEnv("CRON_SECRET", "a-secret-of-enough-length")
    expect((await GET(new Request("http://x", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401)
    vi.unstubAllEnvs()
  }, 60_000)

  it("each group of forecasts keeps its own schedule", async () => {
    const { runDue } = await make()
    const before = (await db.organization.findUniqueOrThrow({ where: { id: org.id } })).settings as Record<string, unknown>
    await db.organization.update({ where: { id: org.id }, data: { settings: { ...before, forecastPeopleSchedule: "monthly", forecastTimeSchedule: "weekly" } } })
    await db.forecastRun.updateMany({ where: { orgId: org.id }, data: { createdAt: new Date(now.getTime() - 8 * DAY) } })
    await runDue(now)
    const made = await db.forecastRun.findFirstOrThrow({ where: { orgId: org.id }, orderBy: { createdAt: "desc" } })
    expect(made).toMatchObject({ status: "READY", parts: ["time"] })
    expect([...new Set((await db.forecast.findMany({ where: { runId: made.id }, select: { metric: true } })).map((f) => f.metric))].sort()).toEqual(["attendance", "leave"])
    // The headcount stays the one of the earlier run, and is still found
    expect((await page("sa", "headcount")).forecast?.status).toBe("READY")
    await db.organization.update({ where: { id: org.id }, data: { settings: { ...before, forecastPeopleSchedule: "manual", forecastTimeSchedule: "manual" } } })
    await db.forecastRun.updateMany({ where: { orgId: org.id }, data: { createdAt: new Date(now.getTime() - 60 * DAY) } })
    const runs = await db.forecastRun.count({ where: { orgId: org.id } })
    await runDue(now)
    expect(await db.forecastRun.count({ where: { orgId: org.id } })).toBe(runs)
    await db.organization.update({ where: { id: org.id }, data: { settings: before as never } })
  }, 60_000)

  it("saves, shows and deletes scenarios with the rules", async () => {
    const { deleteScenario, saveScenario } = await import("@/server/actions/forecasting")
    const { scenarios } = await load()
    const f = (await scenarios(await see("hm"))).forecast!
    const a = { hires: 10, hireMonth: 2, attritionPct: 0, growthPct: 0 }
    const as = (k: string) => { session.actor = who[k] }
    as("lead"); expect((await saveScenario(org.slug, { forecastId: f.id, name: "x", assumptions: a })).ok).toBe(false)
    as("away"); expect((await saveScenario(stranger.slug, { forecastId: f.id, name: "x", assumptions: a })).ok).toBe(false)
    as("hm")
    expect((await saveScenario(org.slug, { forecastId: f.id, name: " ", assumptions: a })).ok).toBe(false)
    expect((await saveScenario(org.slug, { forecastId: f.id, name: "x", assumptions: { ...a, hires: 5000 } })).ok).toBe(false)
    expect(await saveScenario(org.slug, { forecastId: f.id, name: "New office", assumptions: a })).toMatchObject({ ok: true })
    const [s] = (await scenarios(await see("hm"))).saved
    expect(s).toMatchObject({ name: "New office", by: "hm", mine: true })
    expect(s.values[0]).toBe(Math.round(s.forecast[0]))
    expect(s.values[1]).toBe(Math.round(s.forecast[1] + 10))
    as("ha"); expect((await deleteScenario(org.slug, s.id)).ok).toBe(false)
    expect((await scenarios(await see("ha"))).saved[0].mine).toBe(false)
    as("sa"); expect((await deleteScenario(org.slug, s.id)).ok).toBe(true)
  })
})
