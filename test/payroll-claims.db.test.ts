// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// Claims, loans and advances: nothing is paid twice, nobody decides for themselves, and what a salary cannot cover moves on.
import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

process.env.PROFILE_ENCRYPTION_KEY ||= randomBytes(32).toString("base64")
const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const state = vi.hoisted(() => ({ actor: null as unknown, later: [] as (() => Promise<unknown>)[], files: new Map<string, Uint8Array>(), today: "2027-01-10" }))
vi.mock("@/lib/access", () => ({ requireActor: async () => state.actor, isAuthError: () => false, isServiceError: () => false }))
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("next/server", async (load) => ({ ...(await load<object>()), after: (f: () => Promise<unknown>) => { state.later.push(f) } }))
vi.mock("@/lib/storage", () => ({
  saveFile: async (key: string, data: Uint8Array) => { state.files.set(key, data); return key }, removeFile: async (key: string) => { state.files.delete(key) },
  openFile: async (key: string) => (state.files.has(key) ? new Blob([new Uint8Array(state.files.get(key)!)]).stream() : null),
}))
vi.mock("@/lib/dates", async (load) => ({ ...(await load<object>()), orgToday: () => new Date(`${state.today}T00:00:00Z`) }))

type P = Actor & { employeeId: string }
const stamp = Date.now(), slug = `vitest-claims-${stamp}`, SELF = "You cannot do this for yourself. Ask another admin."
const day = (s: string) => new Date(`${s}T00:00:00Z`)
const people: Record<string, P> = {}
const as = (k: string) => { state.actor = { ...people[k], signedInAt: Date.now() } }
let orgId = "", periodId = "", february = ""
const A = () => import("@/server/actions/payroll/claims"), runs = () => import("@/server/actions/payroll/runs"), months = () => import("@/server/actions/payroll/months")
type Said = { ok: boolean; message: string }
const ok = async (r: Promise<Said>) => { const x = await r; expect(x, x.message).toMatchObject({ ok: true }); return x }
const run = (p = periodId) => db.payrollRun.findFirstOrThrow({ where: { orgId, periodId: p } })
const step = async (p = periodId) => { const r = await run(p); return { runId: r.id, revision: r.revision } }
const row = (k: string, p = periodId) => db.payrollRunEmployee.findFirstOrThrow({ where: { orgId, employeeId: people[k].employeeId, run: { periodId: p } }, include: { lines: { orderBy: { position: "asc" } } } })
const line = async (k: string, code: string, p = periodId) => (await row(k, p)).lines.filter((l) => l.componentCode === code).map((l) => [l.name, l.amount.toFixed(2)])
const open = (p: string, status: "OPEN" | "INPUTS_CLOSED") => db.payrollPeriod.update({ where: { id: p }, data: { status } })
const calculate = async (p = periodId) => { as("admin"); await ok((await runs()).calculatePayroll(slug, { periodId: p })); for (const f of state.later.splice(0)) await f() }
const submit = async (p = periodId) => { as("admin"); await ok((await runs()).submitPayroll(slug, { ...(await step(p)), submit: true })) }
const lockIt = async (p = periodId) => {
  await open(p, "INPUTS_CLOSED"); await calculate(p); await submit(p)
  as("boss"); await ok((await runs()).decidePayroll(slug, { ...(await step(p)), approve: true })); await ok((await runs()).lockPayroll(slug, await step(p)))
}
const unlock = async (p = periodId) => { as("boss"); return ok((await runs()).unlockPayroll(slug, { ...(await step(p)), reason: "Something was wrong" })) }
const PDF = new TextEncoder().encode("%PDF-1.4 test")
const claim = async (d: Record<string, string> = {}, file: File | null = new File([PDF], "bill.pdf"), headers = {}) => {
  const body = new FormData(); for (const [k, v] of Object.entries({ type: "PHONE_CLAIM", spentOn: "2027-01-05", amount: "800", note: "Phone bill", ...d })) body.set(k, v)
  if (file) body.set("file", file)
  const r = await (await import("@/app/api/payroll/claims/route")).POST(new Request(`http://x/api?orgSlug=${slug}`, { method: "POST", body, headers }))
  return { status: r.status, message: (await r.json()).message as string }
}
const bill = async (id: string) => (await (await import("@/app/api/payroll/claims/[id]/route")).GET(new Request(`http://x/api?orgSlug=${slug}`), { params: Promise.resolve({ id }) })).status
const claims = (k = "asha") => db.reimbursementClaim.findMany({ where: { orgId, employeeId: people[k].employeeId }, orderBy: { createdAt: "asc" } })
const last = async (k = "asha") => (await claims(k)).at(-1)!
const trip = (k = "asha", d: object = {}) => db.travelExpense.create({ data: { orgId, employeeId: people[k].employeeId, number: ++trips, placeOfVisit: "Nashik", tripStartDate: day("2027-01-02"), tripEndDate: day("2027-01-03"), purpose: "Visit", totalAmount: 1234.5, status: "APPROVED", createdById: people[k].userId, ...d } })
let trips = 0
const finance = async (id: string) => (await import("@/server/travel")).markPaidExpense(people.admin, id)
const send = async (d: { claimIds?: string[]; travelIds?: string[] }, p = periodId) => (await A()).sendClaims(slug, { periodId: p, claimIds: [], travelIds: [], ...d })
const inputs = (sourceId: string) => db.payrollInput.findMany({ where: { orgId, sourceId }, orderBy: { createdAt: "asc" } })
const loans = (k = "asha") => db.employeeLoan.findMany({ where: { orgId, employeeId: people[k].employeeId }, orderBy: { createdAt: "asc" }, include: { instalments: { orderBy: { dueMonth: "asc" } } } })
const loan = async (k = "asha") => { const l = (await loans(k)).at(-1)!; return { ...l, rows: l.instalments.map((i) => [i.dueMonth.toISOString().slice(0, 7), i.principal.plus(i.interest).toFixed(2), i.recovered.toFixed(2)]) } }
const approve = async (k: string, d: object = {}) => (await A()).decideLoan(slug, { approve: true, loanId: (await loan(k)).id, amount: "15000", instalments: 3, rate: "0", start: "2027-01", ...d })
const change = async (k: string, d: object) => (await A()).changeLoan(slug, { loanId: (await loan(k)).id, reason: "Agreed", ...d })
const read = async <T,>(op: "listClaims" | "listLoans", f: (c: never) => Promise<T>) => (await import("@/server/payroll/guard")).payrollRead(slug, op, f as never) as Promise<T>

describe.skipIf(!enabled)("Claims, loans and advances", () => {
  beforeAll(async () => {
    orgId = (await db.organization.create({ data: { name: "मराठी Works ₹", slug } })).id
    const { sealPayment } = await import("@/server/payment-details"), place = await db.location.create({ data: { orgId, name: "Pune", city: "Pune", state: "MH" } })
    const add = async (k: string, role: Role) => {
      const user = await db.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId, userId: user.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", gender: "Male", dateOfBirth: day("1990-05-10"), joinDate: day("2026-04-01"), locationId: place.id } })
      await db.employeePayment.create({ data: { orgId, employeeId: e.id, sealed: sealPayment("saved", orgId, e.id, { pan: "ABCDE1234F", accountNumber: "12345678" } as never) } })
      await db.taxLedger.create({ data: { orgId, employeeId: e.id, taxYear: "2026-27", month: day("2026-12-01"), source: "IMPORT", taxableIncome: 1350000, taxDeducted: 109350 } })
      people[k] = { userId: user.id, orgId, orgSlug: slug, role, employeeId: e.id }
    }
    await add("boss", "SUPER_ADMIN"); await add("admin", "HR_ADMIN"); await add("hrm", "HR_MANAGER"); await add("lead", "MANAGER"); await add("asha", "EMPLOYEE"); await add("ben", "EMPLOYEE")
    await db.employee.update({ where: { id: people.asha.employeeId }, data: { managerId: people.lead.employeeId } })
    const parts: { id: string }[] = []
    for (const [code, wageClass, onPayslip] of [["BASIC", "WAGE", true], ["HRA", "EXCLUDED", true], ["SPECIAL", "WAGE", false]] as const) parts.push(await db.salaryComponent.create({ data: { orgId, code, name: code === "SPECIAL" ? "Secret top-up" : code, kind: "EARNING", wageClass, taxable: true, onPayslip } }))
    const s = await db.salaryStructure.create({ data: { orgId, name: "Standard" } }), v = await db.salaryStructureVersion.create({ data: { orgId, structureId: s.id, version: 1, effectiveFrom: day("2026-04-01"), createdById: people.admin.userId } })
    for (const p of Object.values(people)) {
      const a = await db.salaryAssignment.create({ data: { orgId, employeeId: p.employeeId, versionId: v.id, ctcYear: 1800000, effectiveFrom: day("2026-04-01"), reason: "Test", createdById: people.admin.userId } })
      await db.salaryAssignmentLine.createMany({ data: [75000, 37500, 37500].map((monthAmount, i) => ({ orgId, assignmentId: a.id, componentId: parts[i].id, monthAmount })) })
      await db.salaryAssignment.update({ where: { id: a.id }, data: { status: "APPROVED", decidedById: people.boss.userId, decidedAt: new Date("2026-04-01") } })
    }
    const g = await db.payGroup.create({ data: { orgId, name: "Monthly" } })
    periodId = (await db.payrollPeriod.create({ data: { orgId, payGroupId: g.id, month: day("2027-01-01"), cutoffDate: day("2027-01-25"), payDate: day("2027-02-01"), status: "OPEN" } })).id
    february = (await db.payrollPeriod.create({ data: { orgId, payGroupId: g.id, month: day("2027-02-01"), cutoffDate: day("2027-02-25"), payDate: day("2027-03-01"), status: "OPEN" } })).id
    const rules = await db.statutoryRule.findMany({ select: { id: true } })
    await db.statutoryRuleCheck.createMany({ data: rules.map((r) => ({ orgId, ruleId: r.id, checkedBy: "Test adviser", confirmedById: people.boss.userId })) })
  })
  beforeEach(() => { state.later.length = 0; state.today = "2027-01-10" })
  afterAll(() => db.$disconnect())

  // ---- Claims

  it("takes a claim only for a known kind, with a real bill, up to the limit", async () => {
    as("asha"); expect((await claim()).message).toBe("Choose the kind of claim")
    as("admin"); await ok((await A()).addClaimTypes(slug))
    await db.salaryComponent.updateMany({ where: { orgId, code: "PHONE_CLAIM" }, data: { claimLimit: 1000 } })
    as("asha")
    expect((await claim({}, null)).status).toBe(400)
    expect((await claim({}, new File([new TextEncoder().encode("<script>")], "bill.pdf"))).message).toBe("Choose a PDF, JPG or PNG file")
    expect((await claim({ spentOn: "2027-01-11" })).message).toContain("in the future")
    expect((await claim({ spentOn: "2026-01-09" })).message).toContain("older than a year")
    expect((await claim({ amount: "-5" })).status).toBe(422)
    expect((await claim({}, undefined, { "sec-fetch-site": "cross-site" })).status).toBe(403)
    expect(await claims()).toHaveLength(0)
    expect(state.files.size).toBe(0) // no file is left behind
    expect(await claim()).toMatchObject({ status: 200 })
    expect((await claim()).message).toBe("You have sent this claim already")
    expect((await claim({ amount: "300", note: "Internet" })).message).toBe("The limit for Phone and internet is ₹1000.00 a month. ₹200.00 is left for January 2027")
    expect(await claim({ amount: "900", spentOn: "2026-12-05" })).toMatchObject({ status: 200 }) // another month
    expect(await db.notification.count({ where: { orgId, userId: people.lead.userId, title: "A new claim" } })).toBe(2)
    expect(JSON.stringify(await db.notification.findMany({ where: { orgId }, select: { title: true, body: true } }))).not.toMatch(/800|900/)
  })

  it("shows a claim and its bill only to the person, the manager and the admins", async () => {
    const c = (await claims())[0]
    for (const [k, status] of [["asha", 200], ["lead", 200], ["admin", 200], ["ben", 404], ["hrm", 404]] as const) { as(k); expect(await bill(c.id), k).toBe(status) }
    const { myClaims } = await import("@/server/payroll/claims")
    as("lead"); expect(await read("listClaims", myClaims as never)).toMatchObject({ manager: true, mine: [], team: [{ amount: "900.00" }, { amount: "800.00" }].reverse() })
    as("ben"); expect(await read("listClaims", myClaims as never)).toMatchObject({ manager: false, mine: [], team: [] })
    expect(await db.auditLog.count({ where: { orgId, action: "payroll.openBill" } })).toBe(2) // not for the own bill
  })

  it("is decided by the manager or an admin, never by the person", async () => {
    const [phone, old] = await claims(), decide = async (d: object) => (await A()).decideClaim(slug, d)
    as("ben"); expect((await decide({ claimId: phone.id, approve: true })).ok).toBe(false)
    as("asha"); expect((await decide({ claimId: phone.id, approve: true })).ok).toBe(false)
    as("lead")
    expect((await decide({ claimId: phone.id, approve: true, amount: "801" })).message).toBe("You cannot approve more than the claim")
    expect((await decide({ claimId: phone.id, approve: true, amount: "700" })).message).toBe("Write why you approve less")
    await ok(decide({ claimId: phone.id, approve: true, amount: "700", note: "Private calls" }))
    expect((await decide({ claimId: phone.id, approve: false, note: "Changed my mind" })).ok).toBe(false) // only an admin corrects
    await ok(decide({ claimId: old.id, approve: false, note: "Too late" }))
    as("asha"); expect((await (await A()).withdrawClaim(slug, { claimId: phone.id })).message).toBe("Somebody has decided this claim already")
    as("admin"); expect(await claim()).toMatchObject({ status: 200 })
    expect((await decide({ claimId: (await last("admin")).id, approve: true })).message).toBe(SELF)
    as("boss"); await ok(decide({ claimId: (await last("admin")).id, approve: true }))
  })

  it("goes to a month once, also when two admins send it at the same moment", async () => {
    const phone = (await claims())[0], t = await trip()
    as("lead"); expect((await send({ claimIds: [phone.id] })).ok).toBe(false)
    as("admin")
    expect((await send({ claimIds: [(await last("admin")).id] })).message).toBe(SELF)
    expect((await send({ claimIds: [(await claims())[1].id] })).ok).toBe(false) // rejected
    const both = await Promise.all([send({ claimIds: [phone.id], travelIds: [t.id] }), send({ claimIds: [phone.id], travelIds: [t.id] }, february)])
    expect(both.filter((r) => r.ok)).toHaveLength(1)
    expect((await send({ travelIds: [t.id] }, february)).ok).toBe(false)
    expect((await inputs(phone.id)).map((i) => i.amount!.toFixed(2))).toEqual(["700.00"])
    expect((await inputs(t.id)).map((i) => i.amount!.toFixed(2))).toEqual(["1234.50"])
    // Whichever month won, go on with January
    const i = (await inputs(phone.id))[0]
    if (i.periodId === february) for (const x of [...(await inputs(phone.id)), ...(await inputs(t.id))]) await ok((await months()).removePayrollInput(slug, { inputId: x.id, reason: "Wrong month" }))
    if (i.periodId === february) await ok(send({ claimIds: [phone.id], travelIds: [t.id] }))
  })

  it("cannot be paid by Finance after payroll took it, and the other way round", async () => {
    const t = (await db.travelExpense.findFirstOrThrow({ where: { orgId, payrollInputId: { not: null } } }))
    await expect(finance(t.id)).rejects.toThrow("This claim is paid with the salary")
    // Also code that forgets to look is stopped by the database
    await expect(db.travelExpense.update({ where: { id: t.id }, data: { status: "PAID" } })).rejects.toThrow("Payroll pays this travel claim")
    await expect(db.travelExpense.update({ where: { id: t.id }, data: { totalAmount: 9999 } })).rejects.toThrow("Payroll pays this travel claim")
    await expect(db.travelExpense.update({ where: { id: t.id }, data: { payrollInputId: null } })).rejects.toThrow("Payroll pays this travel claim")
    const paid = await trip("ben"); await finance(paid.id)
    as("admin"); expect((await send({ travelIds: [paid.id] })).message).toContain("paid by Finance")
    expect(await inputs(paid.id)).toHaveLength(0)
    for (const status of ["PENDING", "REJECTED"] as const) expect((await send({ travelIds: [(await trip("ben", { status })).id] })).ok).toBe(false)
  })

  it("is won by exactly one when Finance and payroll act at the same moment", async () => {
    for (let n = 0; n < 6; n++) {
      const t = await trip("ben"); as("admin")
      const [a, b] = await Promise.all([finance(t.id).then(() => true, () => false), send({ travelIds: [t.id] }).then((r) => r.ok)])
      const now = await db.travelExpense.findUniqueOrThrow({ where: { id: t.id } })
      expect([a, b].filter(Boolean), `try ${n}`).toHaveLength(1)
      expect((await inputs(t.id)).length).toBe(b ? 1 : 0)
      expect(now).toMatchObject(b ? { status: "APPROVED" } : { status: "PAID", payrollInputId: null })
    }
  })

  it("can be taken out of the month, and then Finance can pay it", async () => {
    const t = await trip("ben"); as("admin"); await ok(send({ travelIds: [t.id] }))
    await ok((await months()).removePayrollInput(slug, { inputId: (await inputs(t.id))[0].id, reason: "Pay it now" }))
    await finance(t.id)
    expect((await inputs(t.id)).map((i) => i.status)).toEqual(["CANCELLED"])
    // Everything of Ben goes out, so the salary below stays simple
    for (const i of await db.payrollInput.findMany({ where: { orgId, employeeId: people.ben.employeeId, status: "ACTIVE" } })) await ok((await months()).removePayrollInput(slug, { inputId: i.id, reason: "Cleaning" }))
  })

  it("keeps claims away from another company", async () => {
    const other = await db.organization.create({ data: { name: "Other", slug: `${slug}-other` } }), phone = (await claims())[0]
    state.actor = { ...people.admin, orgId: other.id, employeeId: null, signedInAt: Date.now() }
    expect(await bill(phone.id)).toBe(404)
    expect((await (await A()).decideClaim(slug, { claimId: phone.id, approve: true })).message).toBe("Not found")
  })

  // ---- Loans

  it("asks for one loan at a time, and an admin decides, but not for themselves", async () => {
    as("asha"); const ask = async (d: object = {}) => (await A()).requestLoan(slug, { amount: "20000", instalments: 3, reason: "A new roof", ...d })
    expect((await ask({ instalments: 61 })).ok).toBe(false)
    const two = await Promise.all([ask(), ask()])
    expect(two.filter((r) => r.ok)).toHaveLength(1)
    as("lead"); expect((await approve("asha")).ok).toBe(false)
    as("hrm"); expect((await approve("asha")).ok).toBe(false)
    as("asha"); expect((await approve("asha")).ok).toBe(false)
    as("admin")
    expect((await approve("asha", { amount: "20001" })).message).toBe("This is more than the person asked for")
    expect((await approve("asha", { start: "2026-12" })).message).toContain("Choose January 2027 or later")
    await ok(approve("asha"))
    expect((await loan()).rows).toEqual([["2027-01", "5000.00", "0.00"], ["2027-02", "5000.00", "0.00"], ["2027-03", "5000.00", "0.00"]])
    as("asha"); expect((await ask()).message).toContain("First pay back your loan")
    as("admin"); await ok((await A()).requestLoan(slug, { amount: "5000", instalments: 1, reason: "For me" }))
    expect((await approve("admin", { amount: "5000", instalments: 1 })).message).toBe(SELF)
    await ok((await A()).withdrawLoan(slug, { loanId: (await loan("admin")).id }))
    const { myLoans } = await import("@/server/payroll/loans")
    as("ben"); expect(await read("listLoans", myLoans as never)).toMatchObject({ loans: [] })
  })

  it("takes an advance back in one month, without interest", async () => {
    as("ben"); await ok((await A()).requestAdvance(slug, { amount: "10000", month: "2027-01", reason: "Doctor" }))
    as("admin"); const d = { loanId: (await loan("ben")).id, approve: true, amount: "10000", instalments: 1, rate: "0", start: "2027-01" }
    expect((await (await A()).decideLoan(slug, d)).ok).toBe(false) // it is not a loan
    expect((await (await A()).decideAdvance(slug, { ...d, rate: "9" })).message).toContain("no interest")
    await ok((await A()).decideAdvance(slug, d))
  })

  it("moves the rest to the next month: 4,000 left before an instalment of 5,000", async () => {
    await calculate()
    expect(await line("asha", "LOAN_RECOVERY")).toEqual([["Loan", "5000.00"]])
    expect(await line("asha", "TRAVEL_CLAIM")).toEqual([["Travel claim", "1234.50"]])
    expect(await line("ben", "ADVANCE_RECOVERY")).toEqual([["Salary advance", "10000.00"]])
    const r = await row("asha"), before = r.lines.filter((l) => l.kind === "EARNING").reduce((a, l) => a + Number(l.amount), 0) - r.lines.filter((l) => l.kind === "DEDUCTION" && !["LOAN_RECOVERY", "ROUNDING"].includes(l.componentCode)).reduce((a, l) => a + Number(l.amount), 0)
    as("admin"); await ok((await months()).addOneTimeComponents(slug))
    const other = await db.salaryComponent.findFirstOrThrow({ where: { orgId, code: "OTHER_DEDUCTION" } })
    await ok((await months()).savePayrollInput(slug, { periodId, employeeId: people.asha.employeeId, componentId: other.id, amount: (before - 4000).toFixed(2), note: "Damage" }))
    await lockIt()
    expect(await line("asha", "LOAN_RECOVERY")).toEqual([["Loan", "4000.00"]])
    expect((await row("asha")).net.toFixed(2)).toBe("1935.00") // only the claims: 700.00 + 1,234.50
    expect(await db.payrollRunIssue.count({ where: { orgId, code: "RECOVERY_MOVED", employeeId: people.asha.employeeId } })).toBe(1)
    expect(await loan()).toMatchObject({ status: "ACTIVE", rows: [["2027-01", "5000.00", "4000.00"], ["2027-02", "5000.00", "0.00"], ["2027-03", "5000.00", "0.00"]] })
    expect((await loan()).balance.toFixed(2)).toBe("11000.00")
    expect(await loan("ben")).toMatchObject({ status: "CLOSED" })
    expect((await claims())[0].status).toBe("PAID")
    expect(await db.travelExpense.findFirstOrThrow({ where: { orgId, payrollInputId: { not: null } } })).toMatchObject({ status: "PAID", paidById: people.boss.userId })
    expect((await finance((await db.travelExpense.findFirstOrThrow({ where: { orgId, payrollInputId: { not: null } } })).id).catch((e) => e.message))).toBe("Only an approved claim can be marked as paid.")
  })

  it("puts everything back after an unlock, and a second lock gives the same", async () => {
    await unlock()
    expect(await loan()).toMatchObject({ status: "ACTIVE", rows: [["2027-01", "5000.00", "0.00"], ["2027-02", "5000.00", "0.00"], ["2027-03", "5000.00", "0.00"]] })
    expect((await loan()).balance.toFixed(2)).toBe("15000.00")
    expect(await loan("ben")).toMatchObject({ status: "ACTIVE" })
    expect((await claims())[0].status).toBe("IN_PAYROLL")
    expect(await db.travelExpense.findFirstOrThrow({ where: { orgId, payrollInputId: { not: null } } })).toMatchObject({ status: "APPROVED", paidById: null, paidAt: null })
    // Nothing changed, so the page does not ask for a new calculation, and it can be sent as it is
    const { getRun } = await import("@/server/payroll/runs")
    as("admin"); const now = await (await import("@/server/payroll/guard")).payrollRead(slug, "getRun", (c) => getRun(c, "2027-01", { page: 1 } as never))
    expect(now.run).toMatchObject({ status: "REVIEW", changed: false })
    await submit()
    // While it waits, the loan stays as it is
    expect((await change("asha", { change: "PAUSE" })).message).toContain("waits for approval or lock")
    as("boss"); await ok((await runs()).decidePayroll(slug, { ...(await step()), approve: true })); await ok((await runs()).lockPayroll(slug, await step()))
    expect((await loan()).balance.toFixed(2)).toBe("11000.00")
  })

  it("takes the rest and the next instalment in February", async () => {
    await open(february, "INPUTS_CLOSED"); await calculate(february)
    expect(await line("asha", "LOAN_RECOVERY", february)).toEqual([["Loan, rest of January 2027", "1000.00"], ["Loan", "5000.00"]])
    expect(await line("ben", "ADVANCE_RECOVERY", february)).toEqual([])
    expect(await line("asha", "TRAVEL_CLAIM", february)).toEqual([])
  })

  it("can be paused, repaid and planned again, and the calculated month sees it", async () => {
    as("admin")
    await ok(change("asha", { change: "PAUSE" }))
    expect((await (await runs()).submitPayroll(slug, { ...(await step(february)), submit: true })).message).toContain("Something changed after the calculation for asha Test")
    await calculate(february); expect(await line("asha", "LOAN_RECOVERY", february)).toEqual([])
    expect((await change("asha", { change: "RESUME", start: "2027-01" })).message).toContain("Choose February 2027 or later")
    await ok(change("asha", { change: "RESUME", start: "2027-03" }))
    expect((await loan()).rows).toEqual([["2027-01", "4000.00", "4000.00"], ["2027-03", "3667.00", "0.00"], ["2027-04", "3667.00", "0.00"], ["2027-05", "3666.00", "0.00"]])
    expect((await change("asha", { change: "REPAY", amount: "11001" })).message).toBe("Only ₹11000.00 is left to pay back")
    await ok(change("asha", { change: "REPAY", amount: "5000" }))
    expect((await loan()).balance.toFixed(2)).toBe("6000.00")
    await ok(change("asha", { change: "NEW_TERMS", instalments: 2, rate: "12", start: "2027-02" }))
    const l = await loan(); expect(l.interestRate.toString()).toBe("0.12"); expect(l.rows.map((r) => r[0])).toEqual(["2027-01", "2027-02", "2027-03"])
    expect(l.instalments[1].interest.toFixed(2)).toBe("60.00") // 1% of 6,000
    await calculate(february); expect(await line("asha", "LOAN_RECOVERY", february)).toEqual([["Loan", "3045.00"]])
    // The calculated salary names an instalment that disappears
    await ok(change("asha", { change: "REPAY", amount: "6000" }))
    expect(await loan()).toMatchObject({ status: "CLOSED" })
    expect((await loan()).balance.toFixed(2)).toBe("0.00")
    await calculate(february); expect(await line("asha", "LOAN_RECOVERY", february)).toEqual([])
  })

  it("gives a claim back when the person gets no salary in that month", async () => {
    await open(february, "OPEN"); const t = await trip("ben"); as("admin"); await ok(send({ travelIds: [t.id] }, february))
    await db.employeePayrollProfile.createMany({ data: { orgId, employeeId: people.ben.employeeId, payGroupId: (await db.payGroup.findFirstOrThrow({ where: { orgId } })).id, payrollStopped: true, stopReason: "Long leave" } })
    await lockIt(february)
    expect((await inputs(t.id)).map((i) => i.status)).toEqual(["CANCELLED"])
    expect(await db.travelExpense.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({ status: "APPROVED", payrollInputId: null })
    await finance(t.id) // now Finance can pay it
  })
})
