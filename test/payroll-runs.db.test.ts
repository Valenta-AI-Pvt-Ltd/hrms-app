// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// The calculation of a month: jobs, a stopped server, problems, warnings, and 1,000 people.
import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

process.env.PROFILE_ENCRYPTION_KEY ||= randomBytes(32).toString("base64")
const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const state = vi.hoisted(() => ({ actor: null as unknown, later: [] as (() => Promise<unknown>)[] }))
vi.mock("@/lib/access", () => ({ requireActor: async () => state.actor, isAuthError: () => false, isServiceError: () => false }))
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("next/server", async (load) => ({ ...(await load<object>()), after: (f: () => Promise<unknown>) => { state.later.push(f) } }))

type P = Actor & { employeeId: string }
const stamp = Date.now(), slug = `vitest-run-${stamp}`, MONTH = "2027-01", NO = "You do not have permission to do this", day = (s: string) => new Date(`${s}T00:00:00Z`)
const people: Record<string, P> = {}, ids: Record<string, string> = {}
const as = (k: string) => { state.actor = people[k] }
let orgId = "", periodId = ""
const act = () => import("@/server/actions/payroll/runs"), jobs = () => import("@/server/payroll/jobs"), service = () => import("@/server/payroll/runs")
const soon = () => Date.now() + 100_000
const start = async (employeeIds?: string[]) => (await act()).calculatePayroll(slug, { periodId, employeeIds })
/** What the server does after its answer */
const later = async () => { const list = state.later.splice(0); await Promise.all(list.map((f) => f())) }
const all = async () => { const r = await start(); expect(r).toMatchObject({ ok: true }); await later() }
const run = () => db.payrollRun.findFirstOrThrow({ where: { orgId } })
const row = (k: string) => db.payrollRunEmployee.findFirst({ where: { orgId, employeeId: people[k].employeeId }, include: { lines: { orderBy: { position: "asc" } } } })
const lines = async (k: string) => Object.fromEntries((await row(k))!.lines.map((l) => [l.componentCode, l.amount.toFixed(2)]))
const codes = async (k: string) => (await db.payrollRunIssue.findMany({ where: { orgId, employeeId: people[k].employeeId }, orderBy: { code: "asc" } })).map((i) => i.code)
const view = async (f: object = {}) => { const { payrollRead } = await import("@/server/payroll/guard"), s = await service(); return (await payrollRead(slug, "getRun", (c) => s.getRun(c, MONTH, { page: 1, ...f }))).run }
const issues = async () => { const { payrollRead } = await import("@/server/payroll/guard"), s = await service(); return payrollRead(slug, "listIssues", (c) => s.listIssues(c, MONTH)) }

async function salaries(list: { employeeId: string; monthly: [number, number, number] }[], from = "2026-04-01") {
  const v = await db.salaryStructureVersion.findFirstOrThrow({ where: { orgId } }), who = people.boss.userId
  const made = list.map((l) => ({ ...l, id: crypto.randomUUID() }))
  await db.salaryAssignment.createMany({ data: made.map((m) => ({ id: m.id, orgId, employeeId: m.employeeId, versionId: v.id, ctcYear: m.monthly.reduce((a, b) => a + b, 0) * 12, effectiveFrom: day(from), reason: "Test", createdById: people.admin.userId })) })
  await db.salaryAssignmentLine.createMany({ data: made.flatMap((m) => ["BASIC", "HRA", "SPECIAL"].map((c, i) => ({ orgId, assignmentId: m.id, componentId: ids[c], monthAmount: m.monthly[i] }))) })
  await db.salaryAssignment.updateMany({ where: { id: { in: made.map((m) => m.id) } }, data: { status: "APPROVED", decidedById: who, decidedAt: new Date("2026-04-01") } })
}

describe.skipIf(!enabled)("Payroll runs", () => {
  beforeAll(async () => {
    const org = await db.organization.create({ data: { name: "runs", slug } }), { sealPayment } = await import("@/server/payment-details")
    orgId = org.id
    const place = await db.location.create({ data: { orgId, name: "Pune", city: "Pune", state: "MH" } })
    const add = async (k: string, role: Role, more: object = {}, pay: { pan: string; accountNumber: string } | null = { pan: "ABCDE1234F", accountNumber: "12345678" }) => {
      const user = await db.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId, userId: user.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", gender: "Male", dateOfBirth: day("1990-05-10"), joinDate: day("2026-04-01"), locationId: place.id, ...more } })
      if (pay) await db.employeePayment.create({ data: { orgId, employeeId: e.id, sealed: sealPayment("saved", orgId, e.id, pay as never) } })
      people[k] = { userId: user.id, orgId, orgSlug: slug, role, employeeId: e.id }
    }
    await add("boss", "SUPER_ADMIN"); await add("admin", "HR_ADMIN"); await add("hrm", "HR_MANAGER")
    await add("asha", "EMPLOYEE"); await add("low", "EMPLOYEE"); await add("nopan", "EMPLOYEE", {}, null); await add("nosalary", "EMPLOYEE"); await add("half", "EMPLOYEE", { joinDate: day("2027-01-17") }); await add("stopped", "EMPLOYEE")
    await db.salaryComponent.createMany({ data: [["BASIC", "WAGE"], ["HRA", "EXCLUDED"], ["SPECIAL", "WAGE"], ["BONUS", "EXCLUDED"]].map(([code, w]) => ({ orgId, code, name: code, kind: "EARNING", wageClass: w as "WAGE" })) })
    for (const c of await db.salaryComponent.findMany({ where: { orgId } })) ids[c.code] = c.id
    const s = await db.salaryStructure.create({ data: { orgId, name: "Standard" } })
    await db.salaryStructureVersion.create({ data: { orgId, structureId: s.id, version: 1, effectiveFrom: day("2026-04-01"), createdById: people.admin.userId } })
    const big: [number, number, number] = [75000, 37500, 37500], who = (k: string) => people[k].employeeId
    await salaries([...["boss", "admin", "hrm", "asha", "nopan", "stopped"].map((k) => ({ employeeId: who(k), monthly: big })), { employeeId: who("low"), monthly: [10000, 5000, 5000] }])
    await salaries([{ employeeId: who("half"), monthly: [31000, 0, 0] }], "2027-01-17")
    const g = await db.payGroup.create({ data: { orgId, name: "Monthly" } })
    await db.employeePayrollProfile.create({ data: { orgId, employeeId: who("stopped"), payGroupId: g.id, payrollStopped: true, stopReason: "Long leave" } })
    periodId = (await db.payrollPeriod.create({ data: { orgId, payGroupId: g.id, month: day("2027-01-01"), cutoffDate: day("2027-01-25"), payDate: day("2027-02-01") } })).id
    // Asha: nine earlier months, two unpaid days given by HR, and a bonus
    await db.taxLedger.createMany({ data: ["asha", "nopan"].map((k) => ({ orgId, employeeId: who(k), taxYear: "2026-27", month: day("2026-12-01"), source: "IMPORT" as const, taxableIncome: 1350000, taxDeducted: 109350 })) })
    await db.lopAdjustment.create({ data: { orgId, employeeId: who("asha"), month: day("2027-01-01"), days: 2, reason: "Agreed" } })
    await db.payrollInput.create({ data: { orgId, periodId, employeeId: who("asha"), componentId: ids.BONUS, amount: 25000.5, createdById: people.admin.userId } })
  })
  beforeEach(() => { as("admin"); state.later.length = 0 })
  afterAll(() => db.$disconnect())

  it("stops for everybody until the adviser has confirmed the rules", async () => {
    for (const k of ["hrm", "asha"]) { as(k); expect(await start()).toEqual({ ok: false, message: NO }) }
    as("admin")
    await all()
    expect(await run()).toMatchObject({ status: "REVIEW", preparedById: people.admin.userId })
    expect(await codes("asha")).toEqual(["RULE_NOT_CHECKED", "RULE_NOT_CHECKED", "RULE_NOT_CHECKED", "RULE_NOT_CHECKED"])
    expect((await row("asha"))).toMatchObject({ resultHash: null, lines: [] })
    const rules = await db.statutoryRule.findMany({ select: { id: true } })
    await db.statutoryRuleCheck.createMany({ data: rules.map((r) => ({ orgId, ruleId: r.id, checkedBy: "Test adviser", confirmedById: people.boss.userId })) })
  })

  it("calculates every person with the right amounts", async () => {
    await all()
    // 29 of 31 days of 1,50,000, and the bonus. Special allowance counts as wages
    expect(await lines("asha")).toMatchObject({ BASIC: "70161.29", HRA: "35080.65", SPECIAL: "35080.65", BONUS: "25000.50", PF_EMPLOYEE: "3000.00", PROFESSIONAL_TAX: "200.00" })
    const a = (await row("asha"))!, sum = (kind: string) => a.lines.filter((l) => l.kind === kind).reduce((t, l) => t + Math.round(Number(l.amount) * 100), 0) / 100
    expect([a.paidDays, a.unpaidDays].map(String)).toEqual(["29", "2"])
    expect([sum("EARNING"), sum("DEDUCTION")]).toEqual([Number(a.gross), Number(a.deductions)])
    expect(Number(a.net)).toBe(Math.round((sum("EARNING") - sum("DEDUCTION")) * 100) / 100)
    expect(a.lines.find((l) => l.componentCode === "INCOME_TAX")!.trace).toMatchObject({ paidBefore: "1350000.00", alreadyDeducted: "109350.00", monthsLeft: 3 })
    expect(a.lines.find((l) => l.componentCode === "BONUS")!.inputId).not.toBeNull()
    expect(a.lines.find((l) => l.componentCode === "PF_EMPLOYEE")!.ruleId).toBe("EPF:2026-09-17")
    expect(await lines("low")).toMatchObject({ BASIC: "10000.00", ESI_EMPLOYEE: "113.00", ESI_EMPLOYER: "488.00" }) // of 15,000: the rent allowance is no wage
    expect(await lines("half")).toMatchObject({ BASIC: "15000.00" }) // 15 of 31 days
  })

  it("lists what must be solved and what to check, for each person", async () => {
    expect(await codes("asha")).toEqual([])
    expect(await codes("nopan")).toEqual(["NO_BANK_ACCOUNT", "NO_PAN"])
    expect(await codes("nosalary")).toContain("NO_SALARY")
    expect(await codes("half")).toEqual(["NO_EARLIER_INCOME"])
    expect(await codes("stopped")).toEqual(["STOPPED"])
    expect(await row("stopped")).toBeNull()
    const v = (await view())!
    expect(v).toMatchObject({ status: "REVIEW", people: 8, changed: false, before: null })
    expect((await view({ show: "BLOCKING" }))!.rows.map((r) => r.name).sort()).toEqual(["nopan Test", "nosalary Test"])
    expect((await view({ search: "asha" }))!.rows).toHaveLength(1)
  })

  it("gives the same result again, and a new one after a change", async () => {
    const before = await run(), a = (await row("asha"))!
    await all()
    expect((await run()).inputHash).toBe(before.inputHash)
    expect((await row("asha"))!.resultHash).toBe(a.resultHash)
    await db.payrollInput.updateMany({ where: { orgId, componentId: ids.BONUS }, data: { amount: 30000 } })
    expect((await view())!.changed).toBe(true)
    expect((await start([people.asha.employeeId])).ok).toBe(true)
    await later()
    expect((await run()).inputHash).not.toBe(before.inputHash)
    expect(await lines("asha")).toMatchObject({ BONUS: "30000.00" })
    expect(await db.payrollRunEmployee.count({ where: { orgId } })).toBe(8) // the others stay
    // The result keeps what it used
    expect((await row("asha"))!.inputCopy).toMatchObject({ person: { name: "asha Test" }, input: { unpaidAdjustment: "2", extras: [{ amount: "30000.00" }], hasPan: true } })
    expect(JSON.stringify((await row("asha"))!.inputCopy)).not.toContain("ABCDE1234F")
  })

  it("accepts a warning with a reason, and keeps it when the same warning comes back", async () => {
    const { acceptPayrollWarning: accept } = await act(), find = async (code: string, k: string) => (await db.payrollRunIssue.findFirstOrThrow({ where: { orgId, code, employeeId: people[k].employeeId } }))
    expect((await accept(slug, { issueId: (await find("NO_PAN", "nopan")).id, reason: "It is fine" })).ok).toBe(false)
    const id = (await find("NO_EARLIER_INCOME", "half")).id
    expect((await accept(slug, { issueId: id, reason: "" })).ok).toBe(false)
    state.actor = { ...people.admin, employeeId: people.half.employeeId } // the own salary
    expect((await accept(slug, { issueId: id, reason: "It is fine" })).message).toContain("yourself"); as("admin")
    expect((await accept(slug, { issueId: id, reason: "First job" })).ok).toBe(true)
    expect((await accept(slug, { issueId: id, reason: "First job" })).ok).toBe(false)
    await all()
    expect(await find("NO_EARLIER_INCOME", "half")).toMatchObject({ acceptReason: "First job", acceptedById: people.admin.userId })
  })

  it("shows an HR manager the problems but no salary, and logs who opens a calculation", async () => {
    as("hrm")
    const list = await issues()
    expect(list.issues.length).toBeGreaterThan(3)
    expect(list.issues.map((i) => i.message).join()).not.toMatch(/₹|\d\.\d\d|\d{5,}/)
    expect(list.issues.filter((i) => i.accepted).map((i) => i.accepted)).toEqual(["Accepted"]) // not the reason
    await expect(view()).rejects.toThrow(NO)
    const { openRunPerson } = await act(), open = (k: string) => openRunPerson(slug, { runId: list.runId, employeeId: people[k].employeeId })
    expect(await open("asha")).toEqual({ ok: false, message: NO })
    as("admin")
    const r = await open("asha")
    expect(r.ok && r.data!.lines.length).toBeGreaterThan(5)
    expect(await db.auditLog.count({ where: { orgId, action: "payroll.getRunPerson" } })).toBe(1)
  })

  it("compares with the old payroll, for admins only, and logs no amount", async () => {
    const { comparePayroll } = await act(), { id: runId } = await run(), code = (k: string) => `${k}-${stamp}`
    const own = (await db.payrollRunEmployee.findMany({ where: { orgId, runId }, include: { employee: true } })).filter((r) => r.resultHash), rows = own.map((r) => ({ employeecode: r.employee.employeeCode.toUpperCase(), netsalary: r.net.toFixed(2) }))
    const r = await comparePayroll(slug, { runId, rows: rows.map((x) => (x.employeecode === code("asha").toUpperCase() ? { ...x, netsalary: "777123" } : x)) })
    expect(r.ok && r.data).toMatchObject({ same: own.length - 1, different: [{ code: code("asha"), cells: [{ old: "777123.00" }] }], onlyFile: [] })
    expect(await comparePayroll(slug, { runId, rows: [{ netsalary: "1" }] })).toMatchObject({ ok: true, data: { errors: [expect.stringContaining("Employee code")] } })
    expect(JSON.stringify(await db.auditLog.findMany({ where: { orgId, action: "payroll.compareRun" } }))).toMatch(/^(?!.*777123).*"different":1/)
    as("hrm"); expect(await comparePayroll(slug, { runId, rows })).toEqual({ ok: false, message: NO })
  })

  it("starts once when two people click together, and not while it runs", async () => {
    const r = await Promise.all([start(), start()])
    expect(r.filter((x) => x.ok)).toHaveLength(1)
    expect((await start()).message).toBe("The calculation is already running")
    await later()
    expect((await run()).status).toBe("REVIEW")
  })

  it("finishes after a server stopped in the middle", async () => {
    const { work, needsWorker } = await jobs(), { withPayroll } = await import("@/server/payroll/db"), waits = async () => withPayroll(orgId, async (tx) => needsWorker(tx, orgId, (await run()).id))
    expect((await start()).ok).toBe(true)
    state.later.length = 0 // the server stopped before it began
    expect(await waits()).toBe(true)
    // Another server took the job and stopped as well: the job is free after its time limit
    await db.payrollJob.updateMany({ where: { orgId }, data: { status: "RUNNING", tries: 1, lockedUntil: new Date(Date.now() + 60_000) } })
    expect(await waits()).toBe(false)
    expect(await work(orgId, soon())).toBe(0)
    await db.payrollJob.updateMany({ where: { orgId }, data: { lockedUntil: new Date(Date.now() - 1000) } })
    expect(await waits()).toBe(true)
    expect(await work(orgId, soon())).toBe(1)
    expect((await run()).status).toBe("REVIEW")
  })

  it("lets only the scheduler with the secret continue the work", async () => {
    const { GET } = await import("@/app/api/cron/payroll/route"), call = (secret: string) => GET(new Request("http://x/api/cron/payroll", { headers: { authorization: `Bearer ${secret}` } }))
    await start(); state.later.length = 0
    vi.stubEnv("CRON_SECRET", "a-long-secret-for-tests")
    expect((await call("wrong")).status).toBe(401)
    expect((await run()).status).toBe("CALCULATING")
    expect((await call("a-long-secret-for-tests")).status).toBe(200)
    expect((await run()).status).toBe("REVIEW")
    vi.stubEnv("CRON_SECRET", "short")
    expect((await call("short")).status).toBe(401)
    vi.unstubAllEnvs()
  })

  it("gives up after three stops, and can start again", async () => {
    const { work } = await jobs()
    await start(); state.later.length = 0
    await db.payrollJob.updateMany({ where: { orgId }, data: { status: "RUNNING", tries: 3, lockedUntil: new Date(Date.now() - 1000) } })
    expect(await work(orgId, soon())).toBe(0)
    expect((await run()).status).toBe("FAILED")
    await all()
    expect((await run()).status).toBe("REVIEW")
  })

  it("waits for the month before, and never touches a payroll that was sent for approval", async () => {
    const g = await db.payGroup.findFirstOrThrow({ where: { orgId } }), next = await db.payrollPeriod.create({ data: { orgId, payGroupId: g.id, month: day("2027-02-01"), cutoffDate: day("2027-02-25"), payDate: day("2027-03-01") } })
    const { calculatePayroll } = await act()
    expect(await calculatePayroll(slug, { periodId: next.id })).toMatchObject({ ok: false, message: "First finish the payroll of January 2027" })
    const r = await run()
    await db.payrollRun.update({ where: { id: r.id }, data: { status: "SUBMITTED" } })
    expect(await start()).toMatchObject({ ok: false, message: "This payroll was already sent for approval" })
    await db.payrollRun.update({ where: { id: r.id }, data: { status: "REVIEW" } })
  })

  it("does not reach another company", async () => {
    const other = await db.organization.create({ data: { name: "other", slug: `${slug}-x` } }), { work } = await jobs()
    state.actor = { ...people.boss, orgId: other.id }
    expect(await start()).toMatchObject({ ok: false, message: "Not found" })
    as("admin"); await start(); state.later.length = 0
    expect(await work(other.id, soon())).toBe(0)
    expect((await db.payrollJob.findFirstOrThrow({ where: { orgId } })).status).toBe("WAITING")
    expect(await work(orgId, soon())).toBe(1)
  })

  it("calculates 1,000 people with two workers, each person once", async () => {
    const place = (await db.location.findFirstOrThrow({ where: { orgId } })).id, list = Array.from({ length: 1000 }, (_, i) => ({ n: i, user: crypto.randomUUID(), id: crypto.randomUUID() }))
    await db.user.createMany({ data: list.map((l) => ({ id: l.user, orgId, email: `m${l.n}-${stamp}@example.test`, name: `m${l.n}` })) })
    await db.employee.createMany({ data: list.map((l) => ({ id: l.id, orgId, userId: l.user, employeeCode: `M${l.n}`, firstName: `Made${l.n}`, lastName: "Up", gender: "Female", joinDate: day("2026-04-01"), locationId: place })) })
    await salaries(list.map((l) => ({ employeeId: l.id, monthly: [20000 + l.n, 10000, 5000] })))
    const { work } = await jobs(), { sealPayment } = await import("@/server/payment-details")
    await db.employeePayment.createMany({ data: list.map((l) => ({ orgId, employeeId: l.id, sealed: sealPayment("saved", orgId, l.id, { pan: "ABCDE1234F", accountNumber: "1" } as never) })) })
    await start(); state.later.length = 0
    expect(await db.payrollJob.count({ where: { orgId } })).toBe(41)
    const t = Date.now()
    await work(orgId, Date.now() + 1) // time is over after the first job
    expect((await run()).status).toBe("CALCULATING")
    const done = await Promise.all([work(orgId, soon()), work(orgId, soon())])
    console.log(`1,000 people: ${((Date.now() - t) / 1000).toFixed(1)} seconds`)
    expect(done[0] + done[1]).toBeGreaterThanOrEqual(40)
    expect((await run()).status).toBe("REVIEW")
    expect(await db.payrollRunEmployee.count({ where: { orgId } })).toBe(1008)
    expect(await db.payrollRunEmployee.count({ where: { orgId, employeeId: { in: list.map((l) => l.id) }, resultHash: { not: null } } })).toBe(1000)
    expect((await view({ page: 21 }))!.rows.length).toBe(8)
    // The check before the approval calculates everybody again
    const { changedPeople } = await jobs(), { withPayroll } = await import("@/server/payroll/db"), { unpaidDaysFor } = await import("@/server/loss-of-pay"), r = await run(), from = Date.now(), days = await unpaidDaysFor(orgId, MONTH)
    expect(await withPayroll(orgId, (tx) => changedPeople(tx, r, MONTH, days), { timeout: 60_000 })).toEqual([])
    console.log(`Compared 1,000 people: ${((Date.now() - from) / 1000).toFixed(1)} seconds`)
  }, 120_000)
})
