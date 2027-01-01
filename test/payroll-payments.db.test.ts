// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// Bank payments, returns, reports and the journal of locked months: nobody is paid twice, and every total is the total of the payroll.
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
const stamp = Date.now(), slug = `vitest-payments-${stamp}`
const day = (s: string) => new Date(`${s}T00:00:00Z`)
const people: Record<string, P> = {}
const as = (k: string) => { state.actor = { ...people[k], signedInAt: Date.now() } }
let orgId = "", january = "", february = "", versionId = "", account = ""
const parts: { id: string }[] = []
const A = () => import("@/server/actions/payroll/payments"), runs = () => import("@/server/actions/payroll/runs")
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
const salary = async (k: string, month: number, from: string, decidedAt = new Date()) => {
  const before = await db.salaryAssignment.findFirst({ where: { orgId, employeeId: people[k].employeeId, status: "APPROVED", effectiveTo: null } })
  if (before) await db.salaryAssignment.update({ where: { id: before.id }, data: { effectiveTo: new Date(+day(from) - 86400000) } })
  const a = await db.salaryAssignment.create({ data: { orgId, employeeId: people[k].employeeId, versionId, ctcYear: month * 12, effectiveFrom: day(from), reason: "Test", createdById: people.admin.userId } })
  await db.salaryAssignmentLine.createMany({ data: [month / 2, month / 4, month / 4].map((monthAmount, i) => ({ orgId, assignmentId: a.id, componentId: parts[i].id, monthAmount })) })
  await db.salaryAssignment.update({ where: { id: a.id }, data: { status: "APPROVED", decidedById: people.boss.userId, decidedAt } })
}
const NUMBERS = ["boss", "admin", "hrm", "asha", "ben"]
const bank = (k: string) => ({ pan: "ABCDE1234F", accountNumber: `50100${NUMBERS.indexOf(k)}12345${NUMBERS.indexOf(k)}`, ifsc: "HDFC0001234", uan: `10020030040${NUMBERS.indexOf(k)}`, ...(k === "ben" ? { ifsc: "" } : {}) }) as Record<string, string>
const setBank = async (k: string, change: Record<string, string>) => { const { sealPayment } = await import("@/server/payment-details"); await db.employeePayment.update({ where: { employeeId: people[k].employeeId }, data: { sealed: sealPayment("saved", orgId, people[k].employeeId, { ...bank(k), ...change }) } }) }
const read = async <T>(op: string, work: (c: never) => Promise<T>) => { const { payrollRead } = await import("@/server/payroll/guard"); return payrollRead(slug, op as never, work as never) as Promise<T> }
const get = async (route: Promise<{ GET: (r: Request, p: never) => Promise<Response> }>, q: object, id = "") => {
  const r = await (await route).GET(new Request(`http://x/?${new URLSearchParams({ orgSlug: slug, ...q })}`), { params: Promise.resolve({ id }) } as never), body = await r.text()
  return { status: r.status, body: body.replace(/^\uFEFF/, ""), name: decodeURIComponent(r.headers.get("content-disposition") ?? "") }
}
const file = (id: string) => get(import("@/app/api/payroll/payments/[id]/route") as never, {}, id)
const payment = async (p = january) => { const { getPayment } = await import("@/server/payroll/payments"), r = await run(p); return read("listPayments", (c) => getPayment(c, r.id)) }
const make = async (p = january, who?: string[]) => (await A()).createBatch(slug, { runId: (await run(p)).id, bankAccountId: account, ...(who ? { employeeIds: who.map((k) => people[k].employeeId) } : {}) })
const result = async (batchId: string, d: object) => (await A()).recordResult(slug, { batchId, ...d })
const total = async (p = january) => (await db.payrollRunEmployee.aggregate({ where: { run: { orgId, periodId: p, type: "REGULAR" } }, _sum: { net: true, gross: true, employerCost: true } }))._sum

describe.skipIf(!enabled)("Payment, returns, reports and journal", () => {
  beforeAll(async () => {
    orgId = (await db.organization.create({ data: { name: "Payments", slug } })).id
    const { sealPayment } = await import("@/server/payment-details"), place = await db.location.create({ data: { orgId, name: "Pune", city: "Pune", state: "MH" } })
    for (const [k, role] of [["boss", "SUPER_ADMIN"], ["admin", "HR_ADMIN"], ["hrm", "HR_MANAGER"], ["asha", "EMPLOYEE"], ["ben", "EMPLOYEE"]] as [string, Role][]) {
      const user = await db.user.create({ data: { orgId, email: `${k}-pm-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId, userId: user.id, employeeCode: `${k}-pm-${stamp}`, firstName: k, lastName: "Test", gender: "Male", dateOfBirth: day("1990-05-10"), joinDate: day("2020-01-01"), locationId: place.id } })
      await db.employeePayment.create({ data: { orgId, employeeId: e.id, sealed: sealPayment("saved", orgId, e.id, bank(k)) } })
      await db.taxLedger.create({ data: { orgId, employeeId: e.id, taxYear: "2026-27", month: day("2026-12-01"), source: "IMPORT", taxableIncome: 1350000, taxDeducted: 109350 } })
      people[k] = { userId: user.id, orgId, orgSlug: slug, role, employeeId: e.id }
    }
    for (const [code, wageClass] of [["BASIC", "WAGE"], ["HRA", "EXCLUDED"], ["SPECIAL", "WAGE"]] as const) parts.push(await db.salaryComponent.create({ data: { orgId, code, name: code, kind: "EARNING", wageClass, taxable: true } }))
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
  afterAll(async () => { await db?.$disconnect() })

  it("only a Super Admin adds a bank account, and its number is never stored open", async () => {
    const d = { change: "ADD", name: "Salary account", holder: "Payments Ltd", accountNumber: "0012 3456 7890", ifsc: "hdfc0009999" }
    as("admin"); expect((await (await A()).saveBankAccount(slug, d)).ok).toBe(false)
    as("boss"); state.actor = { ...(state.actor as object), signedInAt: Date.now() - 3600_000 }
    expect((await (await A()).saveBankAccount(slug, d)).message).toContain("sign in again")
    as("boss"); await ok((await A()).saveBankAccount(slug, d)); expect((await (await A()).saveBankAccount(slug, d)).ok).toBe(false)
    const a = await db.companyBankAccount.findFirstOrThrow({ where: { orgId } }); account = a.id
    expect(a.accountLast4).toBe("7890"); expect(JSON.stringify(a) + JSON.stringify(await db.auditLog.findMany({ where: { orgId, action: "payroll.saveBankAccount" } }))).not.toContain("001234567890")
  })

  it("pays once what can be paid, and says why the others wait", async () => {
    as("admin")
    const asha = (await payment()).open.find((p) => p.name.startsWith("asha"))!
    await ok((await A()).holdSalary(slug, { hold: true, runEmployeeId: asha.runEmployeeId, reason: "Papers are missing" }))
    expect((await payment()).open.filter((p) => p.why).map((p) => p.why)).toEqual(["On hold: Papers are missing", "The IFSC code is missing"])
    const two = await Promise.all([make(), make()])
    expect(two.filter((r) => r.ok)).toHaveLength(1)
    expect((await make()).message).toContain("Nobody of these people can be paid")
    const p = await payment(), b = p.batches[0]
    expect(p.batches).toHaveLength(1); expect(b).toMatchObject({ status: "DRAFT", people: 3, mayRelease: false }); expect(p.open).toHaveLength(2)
    expect((await (await A()).holdSalary(slug, { hold: true, runEmployeeId: (await db.payoutItem.findFirstOrThrow({ where: { batchId: b.id, runEmployee: { employeeId: people.boss.employeeId } } })).runEmployeeId, reason: "Too late" })).message).toContain("already in a payment")
    const own = (await db.payrollRunEmployee.findFirstOrThrow({ where: { runId: p.runId, employeeId: people.admin.employeeId } })).id
    expect((await (await A()).holdSalary(slug, { hold: true, runEmployeeId: own, reason: "My own" })).message).toContain("yourself")
  })

  it("needs a Super Admin, and refuses when bank details changed", async () => {
    as("admin"); let b = (await payment()).batches[0]
    expect((await (await A()).releaseBatch(slug, { batchId: b.id })).message).toBe("You do not have permission to do this")
    expect((await file(b.id)).status).toBe(409); expect((await result(b.id, { kind: "ALL", reference: "UTR1", failed: [] })).ok).toBe(false)
    await setBank("hrm", { accountNumber: "999988887777" })
    as("boss"); expect((await (await A()).releaseBatch(slug, { batchId: b.id })).message).toContain("Bank details changed")
    expect((await unlock(january)).message).toContain("Remove it first")
    as("admin"); await ok((await A()).removeBatch(slug, { batchId: b.id })); await ok(make())
    b = (await payment()).batches[0]
    as("boss"); await ok((await A()).releaseBatch(slug, { batchId: b.id }))
    expect((await (await A()).releaseBatch(slug, { batchId: b.id })).ok).toBe(false); expect((await (await A()).removeBatch(slug, { batchId: b.id })).message).toContain("was released")
    expect((await unlock(january)).message).toContain("sent to the bank already")
  })

  it("writes the file for the bank with the exact salaries", async () => {
    as("admin"); const b = (await payment()).batches[0], f = await file(b.id), rows = f.body.trim().split("\r\n").slice(1).map((r) => r.split(","))
    expect(f.status).toBe(200); expect(rows).toHaveLength(3); expect(rows.map((r) => r[1])).toContain("999988887777"); expect(rows.every((r) => r[6] === "001234567890")).toBe(true)
    const { Prisma } = await import("@prisma/client")
    expect(rows.reduce((t, r) => t.plus(r[3]), new Prisma.Decimal(0)).toFixed(2)).toBe(b.total)
    expect((await payment()).batches[0].downloads).toBe(1)
    expect(JSON.stringify(await db.auditLog.findMany({ where: { orgId, action: "payroll.downloadBankFile" } }))).not.toContain("999988887777")
    as("hrm"); expect((await file(b.id)).status).toBe(403)
    // The details change after the release: the old file is not given out again
    await setBank("hrm", { accountNumber: "111122223333" }); as("admin"); expect((await file(b.id)).body).toContain("changed after the release"); await setBank("hrm", { accountNumber: "999988887777" })
  })

  it("records what the bank did, and pays a failed payment again", async () => {
    as("admin"); const b = (await payment()).batches[0], hrm = b.items.find((i) => i.name.startsWith("hrm"))!
    expect(b.items.map((i) => i.account)).toEqual(["FIRST", "FIRST", "FIRST"])
    // One person alone would leave a file that can still be used for this person
    expect((await result(b.id, { kind: "FAILED", itemId: hrm.id, reason: "Account closed" })).message).toContain("result of the whole payment")
    expect((await result(b.id, { kind: "ALL", reference: "UTR-100", failed: [{ itemId: b.items.find((i) => i.name.startsWith("admin"))!.id, reason: "Pay me again" }] })).message).toContain("yourself")
    await ok(result(b.id, { kind: "ALL", reference: "UTR-100", failed: [{ itemId: hrm.id, reason: "Account closed" }] }))
    expect((await result(b.id, { kind: "FAILED", itemId: b.items.find((i) => i.name.startsWith("admin"))!.id, reason: "Pay me again" })).message).toContain("yourself")
    expect((await result(b.id, { kind: "ALL", reference: "UTR-100", failed: [] })).ok).toBe(false)
    expect((await file(b.id)).body).toContain("must not be used again")
    expect((await run(january)).status).toBe("LOCKED")
    expect((await payment()).open.find((p) => p.name.startsWith("hrm"))).toMatchObject({ failed: "Account closed", why: null })
    const asha = (await payment()).open.find((p) => p.name.startsWith("asha"))!
    await ok((await A()).holdSalary(slug, { hold: false, runEmployeeId: asha.runEmployeeId })); await setBank("ben", { ifsc: "SBIN0000001" })
    await ok(make()); const second = (await payment()).batches[0]
    expect(second.people).toBe(3); expect((await result(b.id, { kind: "PAID", itemId: hrm.id, reference: "UTR-100" })).message).toContain("already in another payment")
    as("boss"); await ok((await A()).releaseBatch(slug, { batchId: second.id })); await ok(result(second.id, { kind: "ALL", reference: "UTR-200", failed: [] }))
    expect((await run(january)).status).toBe("PAID"); expect((await unlock(january)).message).toContain("paid already")
  })

  it("opens a paid payroll for payment again when the bank sends money back", async () => {
    as("admin"); const b = (await payment()).batches[0], ben = b.items.find((i) => i.name.startsWith("ben"))!
    await ok(result(b.id, { kind: "FAILED", itemId: ben.id, reason: "Sent back" })); expect((await run(january)).status).toBe("LOCKED")
    expect((await payment()).open.map((p) => p.name)).toEqual(["ben Test"])
    await ok(result(b.id, { kind: "PAID", itemId: ben.id, reference: "UTR-201" })); expect((await run(january)).status).toBe("PAID")
    await expect(db.payrollRun.update({ where: { id: b.id ? (await run(january)).id : "" }, data: { status: "REVIEW" } })).rejects.toThrow()
  })

  it("cannot pay from a sandbox", async () => {
    as("boss"); state.actor = { ...(state.actor as object), sandbox: true }
    expect((await make()).message).toContain("sandbox"); expect((await file("x")).status).toBe(403)
  })

  it("lists the returns with the totals of the payroll", async () => {
    as("admin"); const { listReturns } = await import("@/server/payroll/returns"), list = () => read("listFilings", listReturns as never) as Promise<Awaited<ReturnType<typeof listReturns>>>
    const r = await list(), sums = async (codes: string[]) => (await db.payrollRunLine.aggregate({ where: { orgId, componentCode: { in: codes } }, _sum: { amount: true } }))._sum.amount!.toFixed(2)
    expect(r.open.map((x) => [x.kind, x.due])).toEqual([["TAX", "2027-02-07"], ["PT-MH", "2027-02-15"], ["PF", "2027-02-15"]])
    expect(r.open.map((x) => x.amount)).toEqual([await sums(["INCOME_TAX"]), await sums(["PROFESSIONAL_TAX"]), await sums(["PF_EMPLOYEE", "PF_EMPLOYER", "PENSION_EMPLOYER", "PF_INSURANCE", "PF_ADMIN"])])
    const mark = async (d: object) => (await A()).markFiled(slug, { kind: "PF", month: "2027-01", receiptNumber: "TRRN 1", filedOn: "2027-02-09", amount: "100", ...d })
    expect((await mark({ filedOn: "2027-02-11" })).message).toContain("future"); expect((await mark({ filedOn: "2027-01-31" })).message).toContain("after the month"); expect((await mark({ kind: "ESI" })).ok).toBe(false)
    await ok(mark({})); expect((await list()).done[0]).toMatchObject({ kind: "PF", filed: { differs: true, receipt: "TRRN 1" } })
    await ok(mark({ amount: r.open[2].amount })); expect((await list()).done[0].filed!.differs).toBe(false); expect(await db.statutoryFiling.count({ where: { orgId } })).toBe(1)
    expect((await (await A()).saveRegistration(slug, { kind: "PT", state: "", number: "27123456789P" })).ok).toBe(false)
    await ok((await A()).saveRegistration(slug, { kind: "PF", state: "", number: "PUPUN0012345000" })); expect((await list()).numbers).toEqual([{ kind: "PF", state: "", number: "PUPUN0012345000" }])
    expect(JSON.stringify(await db.statutoryRegistration.findMany({ where: { orgId } }))).not.toContain("PUPUN")
  })

  it("makes the files for the returns", async () => {
    as("admin"); const f = (kind: string, month = "2027-01") => get(import("@/app/api/payroll/returns/route") as never, { kind, month })
    const pf = await f("PF"), rows = pf.body.trim().split("\r\n").map((r) => r.split("#~#"))
    expect(rows).toHaveLength(5); expect(rows.every((r) => r.length === 11 && r[2] === "150000")).toBe(true); expect(rows.map((r) => r[0])).toContain("100200300403")
    const col = (i: number) => rows.reduce((t, r) => t + Number(r[i]), 0), line = async (code: string) => Number((await db.payrollRunLine.aggregate({ where: { orgId, componentCode: code }, _sum: { amount: true } }))._sum.amount)
    expect([col(6), col(7), col(8)]).toEqual([await line("PF_EMPLOYEE"), await line("PENSION_EMPLOYER"), await line("PF_EMPLOYER")])
    expect((await f("PT-MH")).body.trim().split("\r\n")).toEqual(["Amount for one person,People,Total", "200,5,1000"])
    expect((await f("TAX")).body).toContain("ABCDE1234F"); expect((await f("ESI")).body).toContain("Nobody has ESI"); expect([(await f("PF", "2027-02")).status, (await f("TAX_QUARTER")).status, (await f("PT-KA")).status]).toEqual([404, 404, 404])
    await setBank("asha", { uan: "" }); expect((await f("PF")).body).toContain("The UAN is missing for asha Test"); await setBank("asha", {})
    as("hrm"); expect((await f("PF")).status).toBe(403)
  })

  it("adds every report up to the payroll", async () => {
    as("admin"); const { getReport } = await import("@/server/payroll/reports"), t = await total()
    const report = (kind: string, month = "2027-01") => read("getReport", (c) => getReport(c, { kind: kind as "TAX", month, page: 1 })), sum = (r: Awaited<ReturnType<typeof report>>, label: string) => r.totals[r.columns.findIndex((c) => c.label === label)]
    const register = await report("REGISTER")
    expect([sum(register, "Gross"), sum(register, "Net salary"), sum(register, "Cost for the company")]).toEqual([t.gross!.toFixed(2), t.net!.toFixed(2), t.employerCost!.toFixed(2)]); expect(register.people).toBe(5)
    const compare = await report("COMPARE"); expect([sum(compare, "Net salary the month before"), sum(compare, "Difference")]).toEqual(["0.00", t.net!.toFixed(2)])
    expect(sum(await report("STATUTORY"), "PF wages")).toBe("125000.00"); expect(sum(await report("BANK"), "Paid")).toBe(t.net!.toFixed(2))
    expect(sum(await report("TAX"), "Taxable pay")).toBe("7500000.00")
    const csv = await get(import("@/app/api/payroll/reports/route") as never, { kind: "REGISTER", month: "2027-01" })
    expect(csv.body.trim().split("\r\n")).toHaveLength(7); expect(await db.reportExport.count({ where: { orgId } })).toBe(1)
    as("hrm"); await expect(report("REGISTER")).rejects.toThrow("permission")
  })

  it("makes a journal that balances, once for each lock", async () => {
    as("admin"); const { listJournals } = await import("@/server/payroll/accounts"), list = () => read("listJournals", listJournals as never) as Promise<Awaited<ReturnType<typeof listJournals>>>
    const first = await list(), runId = (await run(january)).id, save = async (rows: unknown, control = "Salaries payable") => (await A()).saveMapping(slug, { control, rows }), journal = async () => (await A()).createJournal(slug, { runId })
    expect((await journal()).message).toContain("First save the accounts")
    const rows = first.rows.map(({ code, debit, credit, perDepartment }) => ({ code, debit, credit, perDepartment }))
    expect((await save(rows.map((r) => (r.code === "PF_EMPLOYER" ? { ...r, credit: "" } : r)))).message).toContain("needs both accounts"); expect((await save(rows, "Salaries")).ok).toBe(false)
    await ok(save(rows.map((r) => (r.code === "HRA" ? { ...r, debit: "" } : r)))); expect((await journal()).message).toBe("These lines have no account yet: HRA")
    await ok(save(rows)); const two = await Promise.all([journal(), journal()]); expect(two.filter((r) => r.ok)).toHaveLength(1)
    const j = (await list()).runs[0].journals[0], t = await total()
    expect(j.old).toBe(false); expect(j.lines.find((l) => l.account === "Salaries payable")).toMatchObject({ credit: t.net!.toFixed(2) })
    const s = (await db.$queryRaw<{ d: string; c: string }[]>`SELECT SUM(debit)::text d, SUM(credit)::text c FROM journal_lines WHERE "journalId" = ${j.id}`)[0]; expect(s.d).toBe(s.c); expect(s.d).toBe(j.total)
    const down = (format: string) => get(import("@/app/api/payroll/journals/[id]/route") as never, { format }, j.id)
    expect((await down("csv")).body.trim().split("\r\n")).toHaveLength(j.lines.length + 1); expect((await down("tally")).body).toContain("<DATE>20270131</DATE>"); expect((await list()).runs[0].journals[0].exported).toBe(true)
  })

  it("keeps an old journal apart, and forgets holds, when a month is unlocked", async () => {
    await lockIt(february); as("admin"); const r = await run(february), journal = async () => (await A()).createJournal(slug, { runId: r.id })
    await ok(journal()); await ok((await A()).holdSalary(slug, { hold: true, runEmployeeId: (await payment(february)).open.find((p) => p.name.startsWith("asha"))!.runEmployeeId, reason: "Wait" }))
    await ok(make(february, ["ben"])); as("boss"); expect((await unlock(february)).ok).toBe(false); await ok((await A()).removeBatch(slug, { batchId: (await payment(february)).batches[0].id }))
    expect((await ok(unlock(february))).message).toContain("1 salary was on hold"); expect(await db.salaryHold.count({ where: { orgId, releasedAt: null } })).toBe(0)
    await lockIt(february); as("admin"); await ok(journal())
    const { listJournals } = await import("@/server/payroll/accounts"), l = await (read("listJournals", listJournals as never) as Promise<Awaited<ReturnType<typeof listJournals>>>)
    expect(l.runs[0].journals.map((j) => j.old)).toEqual([false, true])
  }, 30_000)

  it("shows a changed account, and stops the person who changed it", async () => {
    as("admin"); await setBank("hrm", { accountNumber: "999988887777", ifsc: "SBIN0000009" }) // the same last digits
    await db.auditLog.create({ data: { orgId, userId: people.boss.userId, action: "payment.updated", entity: "employee", entityId: people.hrm.employeeId, after: { details: ["ifsc"] } } })
    await ok(make(february, ["hrm", "ben"])); const b = (await payment(february)).batches[0], release = async () => (await A()).releaseBatch(slug, { batchId: b.id })
    expect(Object.fromEntries(b.items.map((i) => [i.name, i.account]))).toEqual({ "ben Test": "SAME", "hrm Test": "CHANGED" })
    as("boss"); expect((await release()).message).toContain("You changed the bank details of hrm Test")
    const { savePayrollSettings } = await import("@/server/actions/payroll/settings"), one = { onePersonApproval: true, changeWarningPct: "10" }
    state.actor = { ...people.boss, signedInAt: Date.now() - 31 * 60000 }; expect((await savePayrollSettings(slug, one)).message).toContain("Sign out")
    as("boss"); await ok(savePayrollSettings(slug, one)); await ok(release())
    expect(await db.notification.findFirst({ where: { orgId, userId: people.admin.userId, title: "One person may now prepare and approve payroll" } })).not.toBeNull()
  })

  it("sees nothing of another company", async () => {
    const other = await db.organization.create({ data: { name: "Other", slug: `${slug}-other` } }), b = await db.payoutBatch.findFirstOrThrow({ where: { orgId } }), j = await db.journalBatch.findFirstOrThrow({ where: { orgId } })
    as("boss"); state.actor = { ...(state.actor as object), orgId: other.id }
    expect((await file(b.id)).status).toBe(404); expect((await make()).message).toBe("Not found"); expect((await result(b.id, { kind: "ALL", reference: "UTR", failed: [] })).message).toBe("Not found")
    expect((await get(import("@/app/api/payroll/journals/[id]/route") as never, {}, j.id)).status).toBe(404)
  })
})
