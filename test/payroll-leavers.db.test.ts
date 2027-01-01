// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// Arrears and final settlements: finished months never change, and no day of salary is paid twice or forgotten.
import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

process.env.PROFILE_ENCRYPTION_KEY ||= randomBytes(32).toString("base64")
const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const state = vi.hoisted(() => ({ actor: null as unknown, later: [] as (() => Promise<unknown>)[], today: "2027-02-10" }))
vi.mock("@/lib/access", () => ({ requireActor: async () => state.actor, isAuthError: () => false, isServiceError: () => false }))
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("next/server", async (load) => ({ ...(await load<object>()), after: (f: () => Promise<unknown>) => { state.later.push(f) } }))
vi.mock("@/lib/dates", async (load) => ({ ...(await load<object>()), orgToday: () => new Date(`${state.today}T00:00:00Z`) }))

type P = Actor & { employeeId: string }
const stamp = Date.now(), slug = `vitest-leavers-${stamp}`, SELF = "You cannot do this for yourself. Ask another admin."
const day = (s: string) => new Date(`${s}T00:00:00Z`)
const people: Record<string, P> = {}
const as = (k: string) => { state.actor = { ...people[k], signedInAt: Date.now() } }
let orgId = "", january = "", february = "", versionId = "", bonus = ""
const parts: { id: string }[] = []
const A = () => import("@/server/actions/payroll/leavers"), runs = () => import("@/server/actions/payroll/runs")
type Said = { ok: boolean; message: string }
const ok = async (r: Promise<Said>) => { const x = await r; expect(x, x.message).toMatchObject({ ok: true }); return x }
const run = (p: string) => db.payrollRun.findFirstOrThrow({ where: { orgId, periodId: p, type: "REGULAR" } })
const step = async (p: string) => { const r = await run(p); return { runId: r.id, revision: r.revision } }
const open = (p: string, status: "OPEN" | "INPUTS_CLOSED") => db.payrollPeriod.update({ where: { id: p }, data: { status } })
const calculate = async (p: string) => { as("admin"); await ok((await runs()).calculatePayroll(slug, { periodId: p })); for (const f of state.later.splice(0)) await f() }
const lockIt = async (p: string) => {
  await open(p, "INPUTS_CLOSED"); await calculate(p)
  as("admin"); await ok((await runs()).submitPayroll(slug, { ...(await step(p)), submit: true }))
  as("boss"); await ok((await runs()).decidePayroll(slug, { ...(await step(p)), approve: true })); await ok((await runs()).lockPayroll(slug, await step(p)))
}
const unlock = async (p: string) => { as("boss"); return (await runs()).unlockPayroll(slug, { ...(await step(p)), reason: "Something was wrong" }) }
const lines = async (k: string, p: string, type: "REGULAR" | "SETTLEMENT" = "REGULAR") => {
  const r = await db.payrollRunEmployee.findFirst({ where: { orgId, employeeId: people[k].employeeId, run: { periodId: p, type, status: { not: "CANCELLED" } } }, include: { lines: { orderBy: { position: "asc" } } } })
  return r && { ...r, of: (code: string) => r.lines.filter((l) => l.componentCode === code).map((l) => [l.name, l.amount.toFixed(2)]) }
}
const salary = async (k: string, month: number, from: string, decidedAt = new Date()) => {
  const before = await db.salaryAssignment.findFirst({ where: { orgId, employeeId: people[k].employeeId, status: "APPROVED", effectiveTo: null } })
  if (before) await db.salaryAssignment.update({ where: { id: before.id }, data: { effectiveTo: new Date(+day(from) - 86400000) } })
  const a = await db.salaryAssignment.create({ data: { orgId, employeeId: people[k].employeeId, versionId, ctcYear: month * 12, effectiveFrom: day(from), reason: "Test", createdById: people.admin.userId } })
  await db.salaryAssignmentLine.createMany({ data: [month / 2, month / 4, month / 4].map((monthAmount, i) => ({ orgId, assignmentId: a.id, componentId: parts[i].id, monthAmount })) })
  await db.salaryAssignment.update({ where: { id: a.id }, data: { status: "APPROVED", decidedById: people.boss.userId, decidedAt } })
}
const preview = async (d: object = {}) => { const r = await (await A()).previewArrears(slug, { periodId: february, fromMonth: "2027-01", ...d }); expect(r, r.message).toMatchObject({ ok: true }); return (r as unknown as { data: { people: { name: string; total: string; stop: string | null; notes: string[]; rows: { name: string; change: string }[] }[] } }).data.people }
const add = async (k: string, total: string) => (await A()).createArrears(slug, { periodId: february, fromMonth: "2027-01", employeeIds: [people[k].employeeId], total, reason: "Late raise" })
const batches = (k: string) => db.arrearBatch.findMany({ where: { orgId, lines: { some: { employeeId: people[k].employeeId } } }, orderBy: { createdAt: "asc" } })
const prepare = async (k: string, d: object = {}) => (await A()).prepareSettlement(slug, { employeeId: people[k].employeeId, noticeDays: "0", leaveDays: "0", gratuity: "USUAL", extras: [], ...d })
const settlement = async (k: string) => { const s = await db.finalSettlement.findFirstOrThrow({ where: { orgId, employeeId: people[k].employeeId, status: { not: "CANCELLED" } }, include: { run: true, lines: true } }); return { ...s, step: { runId: s.runId!, revision: s.run!.revision } } }
const accept = async (k: string) => { as("admin"); for (const i of await db.payrollRunIssue.findMany({ where: { orgId, runId: (await settlement(k)).runId!, acceptedById: null } })) await ok((await runs()).acceptPayrollWarning(slug, { issueId: i.id, reason: "Agreed with the boss" })) }
const finish = async (k: string) => {
  await accept(k); as("admin"); await ok((await runs()).submitPayroll(slug, { ...(await settlement(k)).step, submit: true }))
  as("boss"); await ok((await runs()).decidePayroll(slug, { ...(await settlement(k)).step, approve: true })); await ok((await runs()).lockPayroll(slug, (await settlement(k)).step))
}

describe.skipIf(!enabled)("Arrears and final settlements", () => {
  beforeAll(async () => {
    orgId = (await db.organization.create({ data: { name: "Leavers", slug } })).id
    const { sealPayment } = await import("@/server/payment-details"), place = await db.location.create({ data: { orgId, name: "Pune", city: "Pune", state: "MH" } })
    for (const [k, role] of [["boss", "SUPER_ADMIN"], ["admin", "HR_ADMIN"], ["hrm", "HR_MANAGER"], ["asha", "EMPLOYEE"], ["ben", "EMPLOYEE"], ["dev", "EMPLOYEE"]] as [string, Role][]) {
      const user = await db.user.create({ data: { orgId, email: `${k}-lv-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId, userId: user.id, employeeCode: `${k}-lv-${stamp}`, firstName: k, lastName: "Test", gender: "Male", dateOfBirth: day("1990-05-10"), joinDate: day("2020-01-01"), locationId: place.id } })
      await db.employeePayment.create({ data: { orgId, employeeId: e.id, sealed: sealPayment("saved", orgId, e.id, { pan: "ABCDE1234F", accountNumber: "12345678" } as never) } })
      await db.taxLedger.create({ data: { orgId, employeeId: e.id, taxYear: "2026-27", month: day("2026-12-01"), source: "IMPORT", taxableIncome: 1350000, taxDeducted: 109350 } })
      people[k] = { userId: user.id, orgId, orgSlug: slug, role, employeeId: e.id }
    }
    for (const [code, wageClass] of [["BASIC", "WAGE"], ["HRA", "EXCLUDED"], ["SPECIAL", "WAGE"]] as const) parts.push(await db.salaryComponent.create({ data: { orgId, code, name: code, kind: "EARNING", wageClass, taxable: true } }))
    bonus = (await db.salaryComponent.create({ data: { orgId, code: "BONUS", name: "Bonus", kind: "EARNING", wageClass: "EXCLUDED", reducedByLop: false } })).id
    const s = await db.salaryStructure.create({ data: { orgId, name: "Standard" } }), v = await db.salaryStructureVersion.create({ data: { orgId, structureId: s.id, version: 1, effectiveFrom: day("2026-04-01"), createdById: people.admin.userId } })
    versionId = v.id
    for (const k of Object.keys(people)) await salary(k, 150000, "2026-04-01", new Date("2026-04-01"))
    const g = await db.payGroup.create({ data: { orgId, name: "Monthly" } })
    january = (await db.payrollPeriod.create({ data: { orgId, payGroupId: g.id, month: day("2027-01-01"), cutoffDate: day("2027-01-25"), payDate: day("2027-02-01") } })).id
    february = (await db.payrollPeriod.create({ data: { orgId, payGroupId: g.id, month: day("2027-02-01"), cutoffDate: day("2027-02-25"), payDate: day("2027-03-01") } })).id
    const rules = await db.statutoryRule.findMany({ select: { id: true } })
    await db.statutoryRuleCheck.createMany({ data: rules.map((r) => ({ orgId, ruleId: r.id, checkedBy: "Test adviser", confirmedById: people.boss.userId })) })
    await lockIt(january)
  }, 60_000)
  beforeEach(() => { state.later.length = 0; state.today = "2027-02-10" })
  afterAll(() => db.$disconnect())

  // ---- Arrears

  it("finds nothing to pay when nothing changed, and shows a late raise", async () => {
    as("admin"); expect(await preview()).toEqual([])
    await salary("asha", 180000, "2027-01-16")
    const { payrollRead } = await import("@/server/payroll/guard"), { listArrears } = await import("@/server/payroll/arrears")
    expect((await payrollRead(slug, "previewArrears", listArrears)).late).toMatchObject([{ name: "asha Test", from: "2027-01-16", fromMonth: "2027-01" }])
    // 16 of 31 days with 30,000 more a month
    expect(await preview()).toMatchObject([{ name: "asha Test", total: "15483.88", stop: null, rows: [{ name: "BASIC", change: "7741.94" }, { name: "HRA", change: "3870.97" }, { name: "SPECIAL", change: "3870.97" }] }])
    as("hrm"); expect((await (await A()).previewArrears(slug, { periodId: february, fromMonth: "2027-01" })).ok).toBe(false)
  })

  it("puts them in the open month once, never for oneself", async () => {
    as("asha"); expect((await add("asha", "15483.88")).ok).toBe(false)
    as("admin"); expect((await add("asha", "15483.89")).message).toContain("have just changed")
    const two = await Promise.all([add("asha", "15483.88"), add("asha", "15483.88")])
    expect(two.filter((r) => r.ok)).toHaveLength(1)
    expect(await preview()).toEqual([])
    const { payrollRead } = await import("@/server/payroll/guard"), { listArrears } = await import("@/server/payroll/arrears")
    expect((await payrollRead(slug, "previewArrears", listArrears)).late).toEqual([])
    await salary("admin", 160000, "2027-01-01")
    expect(await preview()).toMatchObject([{ name: "admin Test", stop: "Ask another admin to add your own" }])
    expect((await add("admin", "10000.00")).message).toBe(SELF)
    as("boss"); await ok(add("admin", "10000.00"))
  })

  it("pays them as lines of their own and leaves the finished month alone", async () => {
    await calculate(february)
    const r = (await lines("asha", february))!
    expect([r.of("BASIC"), r.of("HRA")]).toEqual([[["BASIC", "90000.00"], ["BASIC, January 2027", "7741.94"]], [["HRA", "45000.00"], ["HRA, January 2027", "3870.97"]]])
    expect([r.gross.toFixed(2), r.lines.filter((l) => l.forMonth.getUTCMonth() === 0).length]).toEqual(["195483.88", 3])
    expect((await lines("asha", january))!.gross.toFixed(2)).toBe("150000.00")
    expect((await unlock(january)).message).toContain("Arrears of")
  })

  it("can be taken out before the approval, not after", async () => {
    const [b] = await batches("admin")
    as("admin"); expect((await (await A()).cancelArrears(slug, { batchId: b.id, reason: "I do not like it" })).message).toBe(SELF)
    as("boss"); await ok((await A()).cancelArrears(slug, { batchId: b.id, reason: "Wrong person" }))
    expect((await (await A()).cancelArrears(slug, { batchId: b.id, reason: "Wrong person" })).message).toContain("removed or paid already")
    expect(await preview()).toMatchObject([{ name: "admin Test", total: "10000.00" }])
    await ok(add("admin", "10000.00"))
  })

  // ---- Leavers

  it("takes a leaver out of the monthly payroll and pays salary, notice, leave and gratuity", async () => {
    await db.employee.update({ where: { id: people.dev.employeeId }, data: { exitDate: day("2027-02-10"), status: "SEPARATED" } })
    // A loan of 30,000 at 12%: February is due, March and April only without their interest
    const loan = await db.employeeLoan.create({ data: { orgId, employeeId: people.dev.employeeId, kind: "LOAN", principal: 30000, balance: 30000, interestRate: 0.12, instalmentNo: 3, startMonth: day("2027-02-01"), status: "ACTIVE", requestedBy: people.dev.userId } })
    await db.loanInstalment.createMany({ data: [["02", 9901, 300], ["03", 10000, 200.99], ["04", 10099, 100.99]].map(([m, principal, interest]) => ({ orgId, loanId: loan.id, dueMonth: day(`2027-${m}-01`), principal: Number(principal), interest: Number(interest) })) })
    as("admin"); await ok(prepare("dev", { noticeDays: "5", leaveDays: "4", extras: [{ componentId: bonus, amount: "1000", note: "Agreed" }] }))
    const r = (await lines("dev", february, "SETTLEMENT"))!
    expect(r.of("BASIC")).toEqual([["BASIC", "26785.71"]]) // 10 of 28 days
    // Notice 1,50,000 / 30 x 5. Wages 1,12,500 / 26 x 4. Gratuity: 7 years
    expect([r.of("NOTICE_RECOVERY"), r.of("LEAVE_ENCASHMENT"), r.of("GRATUITY"), r.of("BONUS")]).toEqual([[["Notice not served", "25000.00"]], [["Leave paid out", "17307.68"]], [["Gratuity", "454327.00"]], [["Bonus", "1000.00"]]])
    expect(r.of("LOAN_RECOVERY").map((l) => l[1])).toEqual(["10201.00", "10000.00", "10099.00"])
    expect((await db.employeeLoan.findUniqueOrThrow({ where: { id: loan.id } })).balance.toFixed(2)).toBe("30000.00") // until it is final
    expect(await settlement("dev")).toMatchObject({ status: "DRAFT", net: r.net, dueDate: day("2027-02-12") })
    await calculate(february)
    expect(await lines("dev", february)).toBeNull()
  })

  it("calculates again without doubling anything", async () => {
    const before = (await lines("dev", february, "SETTLEMENT"))!
    as("admin"); await ok(prepare("dev", { noticeDays: "5", leaveDays: "4", extras: [{ componentId: bonus, amount: "1000", note: "Agreed" }] }))
    const r = (await lines("dev", february, "SETTLEMENT"))!
    expect([r.net.toFixed(2), r.lines.length]).toEqual([before.net.toFixed(2), before.lines.length])
    expect(await db.payrollInput.count({ where: { orgId, employeeId: people.dev.employeeId, status: "ACTIVE" } })).toBe(4)
    expect(await db.finalSettlement.count({ where: { orgId, employeeId: people.dev.employeeId } })).toBe(1)
  })

  it("needs a reason for each warning, another person, and nobody settles for oneself", async () => {
    as("admin"); const s = (await settlement("dev")).step
    expect((await (await runs()).submitPayroll(slug, { ...s, submit: true })).message).toContain("Write why")
    expect((await db.payrollRunIssue.findMany({ where: { orgId, runId: s.runId } })).map((i) => i.code)).toEqual(["NO_CLEARANCE"])
    await accept("dev")
    await ok((await runs()).submitPayroll(slug, { ...s, submit: true }))
    expect((await (await runs()).decidePayroll(slug, { ...(await settlement("dev")).step, approve: true })).ok).toBe(false)
    expect((await prepare("dev")).message).toContain("waits for approval")
    expect((await db.notification.findFirstOrThrow({ where: { orgId, userId: people.boss.userId }, orderBy: { createdAt: "desc" } }))).toMatchObject({ title: "The final settlement of dev Test waits for approval", link: `/${slug}/payroll/leavers/${people.dev.employeeId}` })
    for (const k of ["hrm", "asha"]) { as(k); expect((await prepare("dev")).ok).toBe(false) }
    await db.employee.update({ where: { id: people.admin.employeeId }, data: { exitDate: day("2027-02-20") } })
    as("admin"); expect((await prepare("admin")).message).toBe(SELF)
    await db.employee.update({ where: { id: people.admin.employeeId }, data: { exitDate: null } })
  })

  it("is final on any day, also before the month, and closes the loan", async () => {
    as("boss"); await ok((await runs()).decidePayroll(slug, { ...(await settlement("dev")).step, approve: true }))
    // What was approved stays in it, also while the month is still open: otherwise Finance could pay a claim again
    const input = await db.payrollInput.findFirstOrThrow({ where: { orgId, employeeId: people.dev.employeeId, componentId: bonus, status: "ACTIVE" } }), set = (status: "ACTIVE" | "CANCELLED") => db.payrollInput.update({ where: { id: input.id }, data: { status } })
    expect((await (await import("@/server/actions/payroll/months")).removePayrollInput(slug, { inputId: input.id, reason: "Take it out" })).message).toContain("final settlement that waits for approval")
    await set("CANCELLED"); expect((await (await runs()).lockPayroll(slug, (await settlement("dev")).step)).message).toContain("removed after the approval"); await set("ACTIVE")
    await ok((await runs()).lockPayroll(slug, (await settlement("dev")).step))
    expect(await settlement("dev")).toMatchObject({ status: "PAID" })
    const loan = await db.employeeLoan.findFirstOrThrow({ where: { orgId, employeeId: people.dev.employeeId } })
    expect([loan.status, loan.balance.toFixed(2)]).toEqual(["CLOSED", "0.00"])
    expect((await db.payrollPeriod.findUniqueOrThrow({ where: { id: february } })).status).not.toBe("CLOSED")
    const r = (await lines("dev", february, "SETTLEMENT"))!, ledger = await db.taxLedger.findFirstOrThrow({ where: { runEmployeeId: r.id } })
    expect(ledger.taxableIncome.toFixed(2)).toBe(r.gross.minus(454327).toFixed(2)) // no tax on the gratuity
    as("admin"); expect((await prepare("dev")).message).toContain("final already")
    expect((await (await import("@/server/actions/payroll/months")).savePayrollInput(slug, { periodId: february, employeeId: people.dev.employeeId, componentId: bonus, amount: "500", note: "Late" })).ok).toBe(false)
  })

  it("a late revision and a leaver are correct in one month", async () => {
    await lockIt(february)
    const asha = (await lines("asha", february))!, dev = (await lines("dev", february, "SETTLEMENT"))!
    expect([asha.gross.toFixed(2), (await batches("asha"))[0].status]).toEqual(["195483.88", "PAID"])
    // Dev has the ten days of February once, and nothing in the monthly payroll
    expect([await lines("dev", february), dev.of("BASIC")]).toEqual([null, [["BASIC", "26785.71"]]])
    // The earlier months took tax for a whole year, so nothing more is due in the last month
    expect(dev.of("INCOME_TAX")).toEqual([])
    expect(await db.taxLedger.count({ where: { orgId, employeeId: people.dev.employeeId, source: "RUN" } })).toBe(2)
  })

  it("an unlock takes back only what belongs to it", async () => {
    await ok(unlock(february))
    expect((await batches("asha"))[0].status).toBe("IN_PAYROLL")
    expect((await settlement("dev")).status).toBe("PAID")
    as("boss"); await ok((await runs()).unlockPayroll(slug, { ...(await settlement("dev")).step, reason: "Wrong notice" }))
    expect((await settlement("dev")).status).toBe("DRAFT")
    const loan = await db.employeeLoan.findFirstOrThrow({ where: { orgId, employeeId: people.dev.employeeId }, include: { instalments: { orderBy: { dueMonth: "asc" } } } })
    expect([loan.status, loan.balance.toFixed(2), loan.instalments.map((i) => [i.interest.toFixed(2), i.recovered.toFixed(2)])]).toEqual(["ACTIVE", "30000.00", [["300.00", "0.00"], ["200.99", "0.00"], ["100.99", "0.00"]]])
  })

  it("takes back the days that the finished month paid after the last day", async () => {
    await db.employee.update({ where: { id: people.ben.employeeId }, data: { exitDate: day("2027-01-20"), status: "SEPARATED" } })
    as("admin"); await ok(prepare("ben", { noticeDays: "-2", gratuity: "USUAL" }))
    const r = (await lines("ben", january, "SETTLEMENT"))!
    expect([r.of("BASIC"), r.of("HRA")]).toEqual([[["BASIC, January 2027", "-26612.90"]], [["HRA, January 2027", "-13306.45"]]]) // 11 of 31 days
    expect([r.of("NOTICE_PAY"), r.of("GRATUITY"), r.of("PF_EMPLOYEE"), r.of("PROFESSIONAL_TAX"), r.paidDays.toString()]).toEqual([[["Notice pay", "10000.00"]], [["Gratuity", "454327.00"]], [], [], "0"])
    expect((await lines("ben", january))!.gross.toFixed(2)).toBe("150000.00")
    await finish("ben")
    expect((await unlock(january)).message).toMatch(/final settlement of ben Test|Arrears of/)
  })

  it("a removed settlement brings the person back into the monthly payroll", async () => {
    as("admin"); await ok((await A()).cancelSettlement(slug, { settlementId: (await settlement("dev")).id, reason: "Stays after all" }))
    expect(await db.payrollInput.count({ where: { orgId, employeeId: people.dev.employeeId, status: "ACTIVE" } })).toBe(0)
    await calculate(february)
    expect((await lines("dev", february))!.of("BASIC")).toEqual([["BASIC", "26785.71"]])
    as("admin"); await ok(prepare("dev"))
    expect(await db.finalSettlement.count({ where: { orgId, employeeId: people.dev.employeeId } })).toBe(2)
  })

  it("says what is unpaid when a settlement is removed after the month", async () => {
    await lockIt(february)
    as("admin"); expect((await (await A()).cancelSettlement(slug, { settlementId: (await settlement("dev")).id, reason: "Stays after all" })).message).toContain("February 2027 is finished without this person")
    await ok(prepare("dev"))
    expect((await lines("dev", february, "SETTLEMENT"))!.of("BASIC")).toEqual([["BASIC", "26785.71"]])
  })

  it("stops without a confirmed gratuity rule", async () => {
    await db.statutoryRuleCheck.deleteMany({ where: { orgId, ruleId: { startsWith: "GRATUITY" } } })
    as("admin"); expect((await prepare("dev")).message).toBe("Your payroll adviser has not confirmed this rule: Gratuity")
  })
})
