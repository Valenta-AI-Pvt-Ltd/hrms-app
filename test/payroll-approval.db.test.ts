// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// Sending, approving, locking and unlocking a payroll month.
import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { calculate, taxableOf } from "@/lib/payroll/calculate"
import { D } from "@/lib/payroll/money"
import type { InputCopy } from "@/server/payroll/person-input"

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
const stamp = Date.now(), slug = `vitest-approve-${stamp}`, NO = "You do not have permission to do this", SAME = "Another person must do this, because you prepared it."
const day = (s: string) => new Date(`${s}T00:00:00Z`)
const people: Record<string, P> = {}, periods: Record<string, string> = {}
const as = (k: string, signedInAt = Date.now()) => { state.actor = { ...people[k], signedInAt } }
let orgId = "", bonus = ""
const act = () => import("@/server/actions/payroll/runs")
const run = (m = "2027-01") => db.payrollRun.findFirstOrThrow({ where: { orgId, periodId: periods[m] } })
const step = async (m?: string) => { const r = await run(m); return { runId: r.id, revision: r.revision } }
const calculateMonth = async (m = "2027-01") => {
  const r = await (await act()).calculatePayroll(slug, { periodId: periods[m] }); expect(r).toMatchObject({ ok: true })
  for (const f of state.later.splice(0)) await f()
}
const submit = async (m?: string, yes = true) => (await act()).submitPayroll(slug, { ...(await step(m)), submit: yes })
const decide = async (approve: boolean, reason?: string, m?: string) => (await act()).decidePayroll(slug, { ...(await step(m)), approve, reason })
const lockMonth = async (m?: string) => (await act()).lockPayroll(slug, await step(m))
const unlock = async (reason = "Wrong bonus", m?: string) => (await act()).unlockPayroll(slug, { ...(await step(m)), reason })
const status = async (m?: string) => (await run(m)).status
const notices = (k: string) => db.notification.findMany({ where: { orgId, userId: people[k].userId, type: "payroll" }, orderBy: { createdAt: "desc" } })
const ok = async (r: Promise<{ ok: boolean; message: string }>) => { const x = await r; expect(x, x.message).toMatchObject({ ok: true }); return x }

describe.skipIf(!enabled)("Payroll approval", () => {
  beforeAll(async () => {
    orgId = (await db.organization.create({ data: { name: "approve", slug } })).id
    const { sealPayment } = await import("@/server/payment-details"), place = await db.location.create({ data: { orgId, name: "Pune", city: "Pune", state: "MH" } })
    const add = async (k: string, role: Role) => {
      const user = await db.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId, userId: user.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", gender: "Male", dateOfBirth: day("1990-05-10"), joinDate: day("2026-04-01"), locationId: place.id } })
      await db.employeePayment.create({ data: { orgId, employeeId: e.id, sealed: sealPayment("saved", orgId, e.id, { pan: "ABCDE1234F", accountNumber: "12345678" } as never) } })
      await db.taxLedger.create({ data: { orgId, employeeId: e.id, taxYear: "2026-27", month: day("2026-12-01"), source: "IMPORT", taxableIncome: 1350000, taxDeducted: 109350 } })
      people[k] = { userId: user.id, orgId, orgSlug: slug, role, employeeId: e.id }
    }
    await add("boss", "SUPER_ADMIN"); await add("admin", "HR_ADMIN"); await add("second", "SUPER_ADMIN"); await add("hrm", "HR_MANAGER"); await add("asha", "EMPLOYEE")
    const parts: { id: string }[] = []
    for (const [code, taxable] of [["BASIC", true], ["SPECIAL", true], ["MEAL", false], ["BONUS", true]] as const) parts.push(await db.salaryComponent.create({ data: { orgId, code, name: code, kind: "EARNING", wageClass: "WAGE", taxable } }))
    bonus = parts[3].id
    const s = await db.salaryStructure.create({ data: { orgId, name: "Standard" } }), v = await db.salaryStructureVersion.create({ data: { orgId, structureId: s.id, version: 1, effectiveFrom: day("2026-04-01"), createdById: people.admin.userId } })
    for (const p of Object.values(people)) {
      const a = await db.salaryAssignment.create({ data: { orgId, employeeId: p.employeeId, versionId: v.id, ctcYear: 1800000, effectiveFrom: day("2026-04-01"), reason: "Test", createdById: people.admin.userId } })
      await db.salaryAssignmentLine.createMany({ data: [75000, 70000, 5000].map((monthAmount, i) => ({ orgId, assignmentId: a.id, componentId: parts[i].id, monthAmount })) })
      await db.salaryAssignment.update({ where: { id: a.id }, data: { status: "APPROVED", decidedById: people.boss.userId, decidedAt: new Date("2026-04-01") } })
    }
    const g = await db.payGroup.create({ data: { orgId, name: "Monthly" } })
    for (const [m, next] of [["2027-01", "2027-02"], ["2027-02", "2027-03"]]) periods[m] = (await db.payrollPeriod.create({ data: { orgId, payGroupId: g.id, month: day(`${m}-01`), cutoffDate: day(`${m}-25`), payDate: day(`${next}-01`) } })).id
    await db.payrollInput.create({ data: { orgId, periodId: periods["2027-01"], employeeId: people.asha.employeeId, componentId: bonus, amount: 25000, createdById: people.admin.userId } })
    const rules = await db.statutoryRule.findMany({ select: { id: true } })
    await db.statutoryRuleCheck.createMany({ data: rules.map((r) => ({ orgId, ruleId: r.id, checkedBy: "Test adviser", confirmedById: people.boss.userId })) })
  })
  beforeEach(() => { as("admin"); state.later.length = 0 })
  afterAll(() => db.$disconnect())

  it("is sent only by an admin, with closed inputs and no open problem", async () => {
    await calculateMonth()
    for (const k of ["hrm", "asha"]) { as(k); expect(await submit()).toEqual({ ok: false, message: NO }) }
    as("admin")
    expect((await submit()).message).toBe("First close the inputs of this month")
    await db.payrollPeriod.update({ where: { id: periods["2027-01"] }, data: { status: "INPUTS_CLOSED" } })
    const r = await run(), issue = await db.payrollRunIssue.create({ data: { orgId, runId: r.id, employeeId: people.asha.employeeId, level: "BLOCKING", code: "NO_PAN", message: "x" } })
    expect((await submit()).message).toBe("1 problem must be solved first")
    await db.payrollRunIssue.delete({ where: { id: issue.id } })
    expect(await status()).toBe("REVIEW")
  })

  it("refuses a payroll whose inputs changed, and names the person", async () => {
    await db.payrollInput.updateMany({ where: { orgId }, data: { amount: 30000 } })
    expect((await submit()).message).toBe("Something changed after the calculation for asha Test. Calculate again first")
    await db.lopAdjustment.create({ data: { orgId, employeeId: people.boss.employeeId, month: day("2027-01-01"), days: 1, reason: "Agreed" } })
    expect((await submit()).message).toContain("boss Test")
    await db.lopAdjustment.deleteMany({ where: { orgId } })
    await db.payrollInput.updateMany({ where: { orgId }, data: { amount: 25000 } })
    await ok(submit())
    expect(await run()).toMatchObject({ status: "SUBMITTED", preparedById: people.admin.userId })
    expect([(await notices("boss")).length, (await notices("second")).length, (await notices("admin")).length, (await notices("hrm")).length]).toEqual([1, 1, 0, 0])
    expect((await notices("boss"))[0]).toMatchObject({ title: "The payroll of January 2027 waits for approval", link: `/${slug}/payroll/months/2027-01/run` })
  })

  it("is not approved by the people who prepared it", async () => {
    expect((await decide(true)).message).toBe(NO) // an HR Admin prepares, but never approves
    expect((await submit(undefined, false)).ok).toBe(true) // the preparer takes it back
    as("boss"); await calculateMonth(); await ok(submit())
    expect((await decide(true)).message).toBe(SAME)
    expect(await notices("admin")).toHaveLength(0) // only Super Admins are asked for an approval
    as("admin"); expect((await decide(true)).message).toBe(NO)
    as("boss"); await ok(submit(undefined, false))
    as("admin"); await ok(submit()) // the boss calculated last, the admin sends it
    as("boss"); expect((await decide(true)).message).toBe(SAME)
    as("hrm"); expect((await decide(true)).message).toBe(NO)
    as("second"); expect((await submit(undefined, false)).message).toContain("Only the person who prepared it")
    expect(await status()).toBe("SUBMITTED")
  })

  it("is sent back with a reason, and an old page cannot decide", async () => {
    as("second")
    const old = await step(), { decidePayroll } = await act()
    expect((await decide(false)).message).toBe("Write why you send it back")
    await ok(decide(false, "The bonus is missing"))
    expect((await notices("admin"))[0]).toMatchObject({ title: "The payroll of January 2027 was sent back", body: "Reason: The bonus is missing" })
    as("admin"); await calculateMonth(); await ok(submit())
    as("second")
    expect((await decidePayroll(slug, { ...old, approve: true })).message).toBe("This run was just changed. Reload the page.")
    expect((await lockMonth()).message).toBe("Only an approved payroll can be locked")
  })

  it("compares everything again at the approval", async () => {
    as("second")
    const a = await db.salaryAssignment.findFirstOrThrow({ where: { orgId, employeeId: people.asha.employeeId } })
    await db.taxLedger.updateMany({ where: { orgId, employeeId: people.asha.employeeId }, data: { taxDeducted: 100000 } })
    expect((await decide(true)).message).toBe("Something changed after the calculation for asha Test. Send it back, so it can be calculated again")
    await db.taxLedger.updateMany({ where: { orgId, employeeId: people.asha.employeeId }, data: { taxDeducted: 109350 } })
    // A person who no longer works here in this month
    await db.employee.update({ where: { id: people.hrm.employeeId }, data: { exitDate: day("2026-12-31") } })
    expect((await decide(true)).message).toContain("hrm Test")
    await db.employee.update({ where: { id: people.hrm.employeeId }, data: { exitDate: null } })
    expect(a.status).toBe("APPROVED")
    const both = await Promise.all([decide(true), decide(true)]) // two clicks
    expect(both.filter((r) => r.ok)).toHaveLength(1)
    expect(await run()).toMatchObject({ status: "APPROVED", approvedById: people.second.userId, onePersonApproved: false })
  })

  it("locks the month, keeps the tax of the year and marks the inputs as paid", async () => {
    expect((await lockMonth()).message).toBe(NO)
    as("second"); await ok(lockMonth())
    expect(await run()).toMatchObject({ status: "LOCKED", lockedById: people.second.userId })
    expect((await db.payrollPeriod.findUniqueOrThrow({ where: { id: periods["2027-01"] } })).status).toBe("CLOSED")
    expect((await db.payrollInput.findFirstOrThrow({ where: { orgId } })).status).toBe("PAID")
    const rows = await db.payrollRunEmployee.findMany({ where: { orgId, runId: (await run()).id }, include: { taxLedger: true, lines: true } }), rules = await import("@/server/payroll/rules")
    const { withPayroll } = await import("@/server/payroll/db"), list = await withPayroll(orgId, (tx) => rules.ruleRows(tx, orgId))
    expect(rows).toHaveLength(5)
    for (const r of rows) { // the same as the calculation itself says
      const { input } = r.inputCopy as unknown as InputCopy, again = calculate({ ...input, salaries: input.salaries.map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, amount: D(String(l.amount)) })) })) }, list)
      expect(r.taxLedger).toMatchObject({ source: "RUN", taxYear: "2026-27" })
      expect([r.taxLedger!.taxableIncome.toFixed(2), r.taxLedger!.taxDeducted.toFixed(2)]).toEqual([again.taxablePay.toFixed(2), again.incomeTax.toFixed(2)])
      expect(taxableOf(r.lines.map((l) => ({ code: l.componentCode, kind: l.kind, amount: l.amount })), input).toFixed(2)).toBe(r.employeeId === people.asha.employeeId ? "170000.00" : "145000.00") // the meal is tax free
    }
    const { savePayrollInput } = await import("@/server/actions/payroll/months")
    as("admin")
    expect((await savePayrollInput(slug, { periodId: periods["2027-01"], employeeId: people.hrm.employeeId, componentId: bonus, amount: "100", note: "Late" })).ok).toBe(false)
    expect((await (await act()).calculatePayroll(slug, { periodId: periods["2027-01"] })).message).toBe("January 2027 is finished")
  })

  it("uses the locked month in the next one, and then keeps it locked", async () => {
    await db.payrollPeriod.update({ where: { id: periods["2027-02"] }, data: { status: "INPUTS_CLOSED" } })
    await calculateMonth("2027-02")
    const r = await db.payrollRunEmployee.findFirstOrThrow({ where: { orgId, runId: (await run("2027-02")).id, employeeId: people.asha.employeeId } })
    expect((r.inputCopy as unknown as InputCopy).input.tax.paidBefore).toBe("1520000.00")
    await ok(submit("2027-02"))
    as("boss")
    expect((await unlock()).message).toBe("The payroll of February 2027 already uses this month. Open that one again first")
    as("admin"); await ok(submit("2027-02", false))
  })

  it("is unlocked only by a Super Admin with a recent sign-in and a reason", async () => {
    expect((await unlock()).message).toBe(NO)
    as("boss", Date.now() - 31 * 60_000); expect((await unlock()).message).toContain("Sign out and sign in again")
    as("boss"); expect((await unlock("")).ok).toBe(false)
    await ok(unlock())
    expect(await run()).toMatchObject({ status: "REVIEW", approvedById: null, lockedById: null })
    expect(await db.taxLedger.count({ where: { orgId, source: "RUN" } })).toBe(0)
    expect((await db.payrollInput.findFirstOrThrow({ where: { orgId } })).status).toBe("ACTIVE")
    expect((await db.payrollPeriod.findUniqueOrThrow({ where: { id: periods["2027-01"] } })).status).toBe("INPUTS_CLOSED")
    // February was calculated with January, so it waits
    as("admin")
    expect((await submit("2027-02")).message).toBe("First finish the payroll of January 2027")
    await calculateMonth() // the old results can be replaced again
  })

  it("lets one person do both only when the setting allows it, and shows it", async () => {
    as("boss"); await ok(submit())
    expect((await decide(true)).message).toBe(SAME)
    await db.payrollSetting.upsert({ where: { orgId }, create: { orgId, onePersonApproval: true }, update: { onePersonApproval: true } })
    as("admin"); expect((await decide(true)).message).toBe(NO) // the setting does not make an HR Admin an approver
    as("boss")
    await ok(decide(true))
    expect((await run()).onePersonApproved).toBe(true)
    await ok(decide(false, "A last check")) // takes the approval back
    expect(await run()).toMatchObject({ status: "REVIEW", onePersonApproved: false, approvedById: null })
  })

  it("keeps the whole story, without amounts in the notices", async () => {
    const { payrollRead } = await import("@/server/payroll/guard"), { getRun } = await import("@/server/payroll/runs")
    const look = async () => (await payrollRead(slug, "getRun", (c) => getRun(c, "2027-01", { page: 1 }))).run!.approval
    expect((await look()).mayDecide).toBe(false) // no buttons for an HR Admin
    as("boss"); const approval = await look()
    expect(approval).toMatchObject({ mine: true, mayDecide: true, preparedBy: "boss Test" })
    expect(approval.events[0]).toMatchObject({ from: "APPROVED", to: "REVIEW", by: "boss Test", reason: "A last check" })
    expect(approval.events.map((e) => e.to)).toContain("LOCKED")
    for (const op of ["submitRun", "decideRun", "lockRun", "unlockRun"]) expect(await db.auditLog.count({ where: { orgId, action: `payroll.${op}` } })).toBeGreaterThan(0)
    for (const n of await db.notification.findMany({ where: { orgId, type: "payroll" } })) expect(n.title + n.body).not.toMatch(/₹|\d{5,}|\d\.\d\d/)
  })

  it("does not reach another company", async () => {
    const other = await db.organization.create({ data: { name: "other", slug: `${slug}-x` } })
    state.actor = { ...people.boss, orgId: other.id, signedInAt: Date.now() }
    for (const f of [submit(), decide(true), lockMonth(), unlock()]) expect((await f).message).toBe("Not found")
  })
})
