// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// The rules of the payroll migration: company separation, locked results, nothing paid twice.
// Locked records cannot be deleted, so the made-up companies stay in the disposable database.
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Prisma, PrismaClient } from "@prisma/client"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const D = (n: number | string) => new Prisma.Decimal(n)
const day = (s: string) => new Date(s + "T00:00:00Z")
let n = 0
const key = () => `${Date.now().toString(36)}-${n++}`

type Tx = Prisma.TransactionClient
const as = async <T>(orgId: string, work: (tx: Tx) => Promise<T>) => (await import("@/server/payroll/db")).withPayroll(orgId, work)
/** What the database says when it refuses. */
const refused = async (p: Promise<unknown>) => {
  try { await p } catch (e) { return String((e as Error).message) }
  return "accepted"
}

/** A company with one person, one component, an open month and a run with a result. */
async function company(sandboxOfId?: string) {
  const k = key()
  const org = await db.organization.create({ data: { name: "payroll", slug: `vitest-pay-${k}`, sandboxOfId } })
  const user = await db.user.create({ data: { orgId: org.id, email: `${k}@example.test`, name: "P", role: "EMPLOYEE" } })
  const emp = await db.employee.create({ data: { orgId: org.id, userId: user.id, employeeCode: k, firstName: "P", lastName: "Test" } })
  return as(org.id, async (tx) => {
    const orgId = org.id
    const group = await tx.payGroup.create({ data: { orgId, name: "Monthly" } })
    const basic = await tx.salaryComponent.create({ data: { orgId, code: "BASIC", name: "Basic", kind: "EARNING" } })
    const period = await tx.payrollPeriod.create({ data: { orgId, payGroupId: group.id, month: day("2027-04-01"), cutoffDate: day("2027-04-25"), payDate: day("2027-05-01") } })
    const run = await tx.payrollRun.create({ data: { orgId, periodId: period.id, preparedById: "hr" } })
    const person = await tx.payrollRunEmployee.create({
      data: { orgId, runId: run.id, employeeId: emp.id, inputCopy: {}, daysInMonth: 30, paidDays: 30, gross: D("50000.10"), deductions: D("0.10"), net: 50000 },
    })
    const line = await tx.payrollRunLine.create({ data: { orgId, runEmployeeId: person.id, componentCode: "BASIC", name: "Basic", kind: "EARNING", amount: D("50000.10"), forMonth: day("2027-04-01"), trace: {} } })
    const structure = await tx.salaryStructure.create({ data: { orgId, name: "Standard" } })
    const version = await tx.salaryStructureVersion.create({ data: { orgId, structureId: structure.id, version: 1, effectiveFrom: day("2027-04-01"), createdById: "hr", lines: { create: { component: { connect: { orgId_id: { orgId, id: basic.id } } }, method: "REMAINDER", position: 1 } } } })
    const bank = await tx.companyBankAccount.create({ data: { orgId, name: "Main", sealed: "x", accountLast4: "1234", fileFormat: "CSV" } })
    return { orgId, emp, group, basic, period, run, person, line, version, bank }
  })
}
type Company = Awaited<ReturnType<typeof company>>
const move = (c: Company, status: Prisma.PayrollRunUpdateInput["status"], data: Prisma.PayrollRunUpdateInput = {}) =>
  as(c.orgId, (tx) => tx.payrollRun.update({ where: { id: c.run.id }, data: { status, ...data } }))
const lock = async (c: Company) => {
  for (const s of ["CALCULATING", "REVIEW", "SUBMITTED"] as const) await move(c, s)
  await move(c, "APPROVED", { approvedById: "boss" })
  await move(c, "LOCKED")
}

describe.skipIf(!enabled)("Payroll tables", () => {
  let a: Company, b: Company
  beforeAll(async () => { a = await company(); b = await company() })
  afterAll(() => db.$disconnect())

  it("shows only the rows of one company, also without a filter", async () => {
    expect((await as(a.orgId, (tx) => tx.payrollRun.findMany())).map((r) => r.orgId)).toEqual([a.orgId])
    expect(await as(a.orgId, (tx) => tx.payrollRunLine.findUnique({ where: { id: b.line.id } }))).toBeNull()
    expect((await as(a.orgId, (tx) => tx.payrollInput.updateMany({ data: { note: "x" }, where: { orgId: b.orgId } }))).count).toBe(0)
    expect(await refused(as(a.orgId, (tx) => tx.payGroup.create({ data: { orgId: b.orgId, name: "Wrong" } })))).toContain("row-level security")
    await expect((async () => as("", async () => 1))()).rejects.toThrow("needs a company")
  })

  it("protects every payroll table with an orgId", async () => {
    const open = await db.$queryRaw<{ t: string }[]>`
      SELECT c.relname AS t FROM pg_class c JOIN pg_attribute x ON x.attrelid = c.oid AND x.attname = 'orgId'
      WHERE c.relkind = 'r' AND has_table_privilege('payroll_app', c.oid, 'UPDATE') AND NOT (c.relrowsecurity AND c.relforcerowsecurity)`
    expect(open).toEqual([])
    // Password and session tables stay closed for payroll
    expect(await refused(as(a.orgId, (tx) => tx.user.findFirst()))).toContain("permission denied")
  })

  it("does not leave the role or the company on the connection", async () => {
    await as(a.orgId, async () => 1)
    const r = await db.$queryRaw<{ who: string; org: string | null }[]>`SELECT current_user::text AS who, current_setting('app.org_id', true) AS org`
    expect(r[0].who).not.toBe("payroll_app")
    expect(r[0].org || null).toBeNull()
  })

  it("refuses links into another company", async () => {
    const data = { orgId: a.orgId, periodId: a.period.id, componentId: a.basic.id, amount: 1, createdById: "hr" }
    expect(await refused(as(a.orgId, (tx) => tx.payrollInput.create({ data: { ...data, employeeId: b.emp.id } })))).toContain("oreign key")
    expect(await refused(as(a.orgId, (tx) => tx.payrollInput.create({ data: { ...data, employeeId: a.emp.id } })))).toBe("accepted")
  })

  it("keeps paise exactly and checks the net salary", async () => {
    const p = await as(a.orgId, (tx) => tx.payrollRunEmployee.findFirstOrThrow())
    expect([p.gross.toFixed(2), p.net.toFixed(2)]).toEqual(["50000.10", "50000.00"])
    expect(await refused(as(a.orgId, (tx) => tx.payrollRunEmployee.update({ where: { id: p.id }, data: { net: 1 } })))).toContain("payroll_run_employees_net")
  })

  it("does not let the preparer approve, unless the run says so", async () => {
    const c = await company()
    for (const s of ["CALCULATING", "REVIEW", "SUBMITTED"] as const) await move(c, s)
    expect(await refused(move(c, "APPROVED"))).toContain("payroll_runs_two_people")
    expect(await refused(move(c, "APPROVED", { approvedById: "hr" }))).toContain("payroll_runs_two_people")
    expect(await refused(move(c, "APPROVED", { approvedById: "hr", onePersonApproved: true }))).toBe("accepted")
  })

  it("follows the states of a run", async () => {
    const c = await company()
    expect(await refused(move(c, "APPROVED", { approvedById: "boss" }))).toContain("cannot go from DRAFT to APPROVED")
    await lock(c)
    expect(await refused(move(c, "CANCELLED"))).toContain("cannot go from LOCKED to CANCELLED")
    expect(await refused(as(c.orgId, (tx) => tx.payrollRun.delete({ where: { id: c.run.id } })))).toContain("cannot be deleted")
  })

  it("does not change results after they are sent for approval", async () => {
    const c = await company()
    const change = () => as(c.orgId, (tx) => tx.payrollRunLine.update({ where: { id: c.line.id }, data: { amount: 1 } }))
    expect(await refused(change())).toBe("accepted")
    await lock(c)
    expect(await refused(change())).toContain("LOCKED cannot be changed")
    expect(await refused(as(c.orgId, (tx) => tx.payrollRunLine.deleteMany()))).toContain("LOCKED cannot be changed")
    expect(await refused(as(c.orgId, (tx) => tx.payrollRunEmployee.update({ where: { id: c.person.id }, data: { gross: 1, deductions: 0, net: 1 } })))).toContain("LOCKED cannot be changed")
    // Not even a query outside withPayroll
    expect(await refused(db.payrollRunLine.deleteMany({ where: { orgId: c.orgId } }))).not.toBe("accepted")
  })

  it("has one regular run for a month", async () => {
    const make = (type: "REGULAR" | "SETTLEMENT") => as(a.orgId, (tx) => tx.payrollRun.create({ data: { orgId: a.orgId, periodId: a.period.id, type, preparedById: "hr" } }))
    expect(await refused(make("REGULAR"))).toContain("Unique constraint")
    expect([await refused(make("SETTLEMENT")), await refused(make("SETTLEMENT"))]).toEqual(["accepted", "accepted"])
  })

  it("takes a claim into payroll once, also when two people do it together", async () => {
    const make = () => as(a.orgId, (tx) => tx.payrollInput.create({ data: { orgId: a.orgId, periodId: a.period.id, employeeId: a.emp.id, componentId: a.basic.id, amount: 100, source: "TRAVEL_EXPENSE", sourceId: "trip-1", createdById: "hr" } }))
    const r = await Promise.all([refused(make()), refused(make())])
    expect(r.filter((x) => x === "accepted")).toHaveLength(1)
    await as(a.orgId, (tx) => tx.payrollInput.updateMany({ where: { sourceId: "trip-1" }, data: { status: "CANCELLED" } }))
    expect(await refused(make())).toBe("accepted")
  })

  it("has one salary on each day and keeps it", async () => {
    const make = (from: string, to: string | null) => as(a.orgId, (tx) => tx.salaryAssignment.create({
      data: { orgId: a.orgId, employeeId: a.emp.id, versionId: a.version.id, ctcYear: 600000, effectiveFrom: day(from), effectiveTo: to && day(to), status: "APPROVED", reason: "Test", createdById: "hr", decidedById: "boss" },
    }))
    const first = await make("2027-04-01", null)
    expect(await refused(make("2027-09-01", null))).toContain("salary_assignments_no_overlap")
    const set = (data: Prisma.SalaryAssignmentUpdateInput) => as(a.orgId, (tx) => tx.salaryAssignment.update({ where: { id: first.id }, data }))
    expect(await refused(set({ ctcYear: 1 }))).toContain("cannot be changed")
    expect(await refused(set({ effectiveTo: day("2027-08-31") }))).toBe("accepted")
    expect(await refused(make("2027-09-01", null))).toBe("accepted")
  })

  it("does not change a structure in use", async () => {
    await as(a.orgId, (tx) => tx.salaryStructureVersion.update({ where: { id: a.version.id }, data: { status: "ACTIVE" } }))
    expect(await refused(as(a.orgId, (tx) => tx.salaryStructureLine.deleteMany({ where: { versionId: a.version.id } })))).toContain("Make a new version")
  })

  it("has one legal rule on each day, and payroll can only read it", async () => {
    const code = `T-${key()}`
    const rule = (state: string | null, from: string, to: string | null) => ({ data: { code, state, effectiveFrom: day(from), effectiveTo: to && day(to), value: {}, sourceName: "Test", sourceUrl: "https://example.test", readOn: day("2027-01-01") } })
    await db.statutoryRule.create(rule(null, "2026-04-01", "2026-09-16"))
    expect(await refused(db.statutoryRule.create(rule(null, "2026-09-16", null)))).toContain("statutory_rules_no_overlap")
    expect(await refused(db.statutoryRule.create(rule(null, "2026-09-17", null)))).toBe("accepted")
    expect(await refused(db.statutoryRule.create(rule("MH", "2026-09-17", null)))).toBe("accepted")
    expect(await refused(as(a.orgId, (tx) => tx.statutoryRule.create(rule("GJ", "2026-04-01", null))))).toContain("permission denied")
  })

  it("pays a locked run once, and then keeps it locked", async () => {
    const c = await company()
    const batch = () => as(c.orgId, (tx) => tx.payoutBatch.create({ data: { orgId: c.orgId, runId: c.run.id, bankAccountId: c.bank.id, createdById: "hr", itemCount: 1, total: 50000 } }))
    const pay = (batchId: string, amount = 50000) => as(c.orgId, (tx) => tx.payoutItem.create({ data: { orgId: c.orgId, batchId, runEmployeeId: c.person.id, amount, accountLast4: "9876" } }))
    const to = (id: string, status: "RELEASED" | "CANCELLED", releasedById?: string) => as(c.orgId, (tx) => tx.payoutBatch.update({ where: { id }, data: { status, releasedById } }))
    expect(await refused(batch())).toContain("Only a locked payroll run")
    await lock(c)
    const one = await batch(), two = await batch()
    expect(await refused(to(one.id, "RELEASED", "boss"))).toContain("does not match")
    expect(await refused(pay(one.id, 60000))).toContain("not the net salary")
    expect(await refused(pay(one.id))).toBe("accepted")
    expect(await refused(pay(two.id))).toContain("Unique constraint")
    expect(await refused(to(one.id, "RELEASED", "hr"))).toContain("payout_batches_two_people")
    expect(await refused(to(one.id, "RELEASED", "boss"))).toBe("accepted")
    expect(await refused(as(c.orgId, (tx) => tx.payoutItem.updateMany({ data: { amount: 1 } })))).toContain("cannot be changed")
    expect(await refused(move(c, "REVIEW"))).toContain("cannot be unlocked")
    // A failed payment can be paid again
    await as(c.orgId, (tx) => tx.payoutItem.updateMany({ data: { status: "FAILED" } }))
    expect(await refused(pay(two.id))).toBe("accepted")
  })

  it("does not pay a salary on hold, and never pays from a sandbox", async () => {
    const c = await company(), s = await company(a.orgId)
    await as(c.orgId, (tx) => tx.salaryHold.create({ data: { orgId: c.orgId, runEmployeeId: c.person.id, reason: "Test", heldById: "hr" } }))
    await lock(c); await lock(s)
    const batch = (x: Company) => as(x.orgId, (tx) => tx.payoutBatch.create({ data: { orgId: x.orgId, runId: x.run.id, bankAccountId: x.bank.id, createdById: "hr" } }))
    const held = await batch(c)
    expect(await refused(as(c.orgId, (tx) => tx.payoutItem.create({ data: { orgId: c.orgId, batchId: held.id, runEmployeeId: c.person.id, amount: 50000, accountLast4: "9876" } })))).toContain("on hold")
    expect(await refused(batch(s))).toContain("sandbox cannot make payments")
  })

  it("finishes only a balanced journal", async () => {
    const { orgId } = a
    const acc = await as(orgId, (tx) => tx.ledgerAccount.create({ data: { orgId, code: "5000", name: "Salaries" } }))
    const j = await as(orgId, (tx) => tx.journalBatch.create({ data: { orgId, runId: a.run.id, createdById: "hr" } }))
    const line = (debit: number, credit: number) => as(orgId, (tx) => tx.journalLine.create({ data: { orgId, journalId: j.id, accountId: acc.id, text: "x", debit, credit } }))
    const finish = () => as(orgId, (tx) => tx.journalBatch.update({ where: { id: j.id }, data: { status: "READY" } }))
    await line(100, 0)
    expect(await refused(finish())).toContain("does not balance")
    expect(await refused(line(5, 5))).toContain("journal_lines_one_side")
    await line(0, 100)
    expect(await refused(finish())).toBe("accepted")
    expect(await refused(line(1, 0))).toContain("finished journal")
  })

  it("only adds to the history", async () => {
    const e = await as(a.orgId, (tx) => tx.payrollRunEvent.create({ data: { orgId: a.orgId, runId: a.run.id, toStatus: "DRAFT", revision: 1, byId: "hr" } }))
    expect(await refused(as(a.orgId, (tx) => tx.payrollRunEvent.delete({ where: { id: e.id } })))).toContain("permission denied")
    expect(await refused(db.payrollRunEvent.updateMany({ where: { id: e.id }, data: { reason: "x" } }))).not.toBe("accepted")
  })

  it("keeps people who have payroll records", async () => {
    expect(await refused(db.employee.delete({ where: { id: a.emp.id } }))).toContain("oreign key")
  })
})
