// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// Payslips and tax declarations: who sees what, the two windows, and what payroll uses.
import { randomBytes } from "node:crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import type { InputCopy } from "@/server/payroll/person-input"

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
const stamp = Date.now(), slug = `vitest-slips-${stamp}`, NO = "You do not have permission to do this", SELF = "You cannot do this for yourself. Ask another admin."
const day = (s: string) => new Date(`${s}T00:00:00Z`)
const people: Record<string, P> = {}
const as = (k: string) => { state.actor = { ...people[k], signedInAt: Date.now() } }
let orgId = "", periodId = ""
const runs = () => import("@/server/actions/payroll/runs"), pay = () => import("@/server/actions/payroll/payslips")
const run = () => db.payrollRun.findFirstOrThrow({ where: { orgId, periodId } })
const step = async () => { const r = await run(); return { runId: r.id, revision: r.revision } }
const row = async (k: string) => db.payrollRunEmployee.findFirstOrThrow({ where: { orgId, employeeId: people[k].employeeId, run: { periodId } }, include: { lines: true } })
const ok = async (r: Promise<{ ok: boolean; message: string }>) => { const x = await r; expect(x, x.message).toMatchObject({ ok: true }); return x }
const calculateMonth = async () => { as("admin"); await ok((await runs()).calculatePayroll(slug, { periodId })); for (const f of state.later.splice(0)) await f() }
const lockMonth = async () => {
  await calculateMonth(); await ok((await runs()).submitPayroll(slug, { ...(await step()), submit: true }))
  as("boss"); await ok((await runs()).decidePayroll(slug, { ...(await step()), approve: true })); await ok((await runs()).lockPayroll(slug, await step()))
}
const pdf = async (id: string, more = "") => (await import("@/app/api/payroll/payslips/[id]/route")).GET(new Request(`http://x/api?orgSlug=${slug}${more}`), { params: Promise.resolve({ id }) })
const mine = async () => { const { payrollRead } = await import("@/server/payroll/guard"), { listMyPayslips } = await import("@/server/payroll/payslips"); return payrollRead(slug, "listMyPayslips", (c) => listMyPayslips(c)) }
const declaration = async () => { const { payrollRead } = await import("@/server/payroll/guard"), { getMyDeclaration } = await import("@/server/payroll/declarations"); return payrollRead(slug, "getMyDeclaration", (c) => getMyDeclaration(c)) }
const listAll = async () => { const { payrollRead } = await import("@/server/payroll/guard"), { listDeclarations } = await import("@/server/payroll/declarations"); return payrollRead(slug, "listDeclarations", (c) => listDeclarations(c, { page: 1 })) }
const save = async (d: object) => (await pay()).saveMyDeclaration(slug, { taxYear: "2026-27", regime: "OLD", submit: true, items: [], ...d })
const INVEST = { section: "INVESTMENT", amount: "100000" }, RENT = { section: "RENT", monthlyRent: "20000", from: "2026-04", to: "2027-03", city: "Pune" }
const proofs = () => import("@/app/api/payroll/proofs/[id]/route")
const PDF = new TextEncoder().encode("%PDF-1.4 test")
const send = async (itemId: string, name = "receipt.pdf", data = PDF, headers = {}) => { const body = new FormData(); body.set("file", new File([data], name)); return (await proofs()).POST(new Request(`http://x/api?orgSlug=${slug}`, { method: "POST", body, headers }), { params: Promise.resolve({ id: itemId }) }) }
const openIt = async (id: string) => (await proofs()).GET(new Request(`http://x/api?orgSlug=${slug}`), { params: Promise.resolve({ id }) })
const removeIt = async (id: string) => (await proofs()).DELETE(new Request(`http://x/api?orgSlug=${slug}`, { method: "DELETE" }), { params: Promise.resolve({ id }) })
const items = (k = "asha") => db.taxDeclarationItem.findMany({ where: { orgId, declaration: { employeeId: people[k].employeeId } }, orderBy: { createdAt: "asc" }, include: { proofs: true } })
const decide = async (i: { id: string; updatedAt: Date }, accepted: string, reason?: string) => (await pay()).decideTaxItem(slug, { itemId: i.id, updatedAt: i.updatedAt.toISOString(), accepted, reason })
const settings = (d: object) => db.payrollSetting.upsert({ where: { orgId }, create: { orgId, ...d }, update: d })
const taxOf = async (k: string) => (((await row(k)).lines.find((l) => l.componentCode === "INCOME_TAX")!.trace) as Record<string, unknown>)

describe.skipIf(!enabled)("Payslips and tax declarations", () => {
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
    periodId = (await db.payrollPeriod.create({ data: { orgId, payGroupId: g.id, month: day("2027-01-01"), cutoffDate: day("2027-01-25"), payDate: day("2027-02-01"), status: "INPUTS_CLOSED" } })).id
    const rules = await db.statutoryRule.findMany({ select: { id: true } })
    await db.statutoryRuleCheck.createMany({ data: rules.map((r) => ({ orgId, ruleId: r.id, checkedBy: "Test adviser", confirmedById: people.boss.userId })) })
  })
  beforeEach(() => { state.later.length = 0; state.today = "2027-01-10" })
  afterAll(() => db.$disconnect())

  // ---- Declarations

  it("takes a declaration only on the open days", async () => {
    as("asha")
    expect((await save({ items: [INVEST] })).message).toBe("The declaration is closed now. Ask HR to open it")
    await settings({ declarationOpens: day("2027-01-01"), declarationCloses: day("2027-01-10"), proofOpens: day("2027-01-20"), proofCloses: day("2027-01-31") })
    state.today = "2027-01-11"; expect((await save({})).ok).toBe(false)
    state.today = "2027-01-10"
    expect((await save({ items: [INVEST, INVEST] })).message).toBe("Enter each kind of saving once")
    expect((await save({ items: [RENT, { ...RENT, from: "2027-03" }] })).message).toBe("Two rent entries have the same month")
    expect((await save({ items: [{ ...RENT, from: "2026-03" }] })).message).toContain("must be in the tax year")
    expect((await save({ items: [{ ...INVEST, id: "somebody-else" }] })).message).toContain("Reload the page")
    expect((await save({ taxYear: "2025-26" })).ok).toBe(false)
    expect(await db.taxDeclarationItem.count({ where: { orgId } })).toBe(0)
  })

  it("keeps a draft private, and payroll does not use it", async () => {
    as("asha"); await ok(save({ submit: false, items: [INVEST, RENT] }))
    const d = await declaration()
    expect(d).toMatchObject({ status: "OPEN", regime: "OLD" })
    // The comparison already uses it. Old: 1,00,000 and rent 12 x (20,000 - 7,500) = 1,50,000, and own PF of three months 9,000
    expect(d.compare).toMatchObject({ complete: true, new: { income: "1725000.00", tax: "150800.00" }, old: { savings: "259000.00", income: "1491000.00" } })
    as("admin")
    expect((await listAll()).rows.find((r) => r.id === people.asha.employeeId)).toMatchObject({ status: "OPEN", regime: null, items: [], toCheck: 0 })
    expect((await decide((await items())[0], "1000")).message).toBe("Not found")
    await calculateMonth()
    expect(await taxOf("asha")).toMatchObject({ regime: "NEW", exemptions: "0.00" })
  })

  it("is used after it is sent, with the declared amounts first", async () => {
    as("asha")
    const [a, b] = await items()
    await ok(save({ items: [{ ...INVEST, id: a.id }, { ...RENT, id: b.id }] }))
    await settings({ proofCloses: day("2027-02-10") }) // January is before the last day for proofs
    await calculateMonth()
    expect(await taxOf("asha")).toMatchObject({ regime: "OLD", exemptions: "259000.00", income: "1491000.00", savings: { INVESTMENT: "109000.00", RENT: "150000.00" } })
    await settings({ proofCloses: day("2027-01-31") })
    await calculateMonth()
    expect(await taxOf("asha")).toMatchObject({ exemptions: "9000.00" }) // nothing is accepted yet, only the own PF
    expect(await db.payrollRunIssue.count({ where: { orgId, employeeId: people.asha.employeeId, code: "PROOFS_WAIT" } })).toBe(1)
  })

  it("takes proofs only from the person, on the open days, and only real PDFs and pictures", async () => {
    as("asha")
    const [a, b] = await items()
    expect((await send(a.id)).status).toBe(409)
    state.today = "2027-01-20"
    expect((await send(a.id, "x.pdf", PDF, { "sec-fetch-site": "cross-site" })).status).toBe(403)
    expect((await send(a.id, "virus.pdf", new TextEncoder().encode("MZ"))).status).toBe(422)
    expect((await send(a.id, "letter.doc", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).status).toBe(422)
    for (const k of ["ben", "lead", "hrm", "admin"]) { as(k); expect((await send(a.id)).status, k).toBe(404) }
    expect(state.files.size).toBe(0)
    as("asha")
    expect((await send(a.id, "../../receipt.pdf")).status).toBe(200); expect((await send(b.id)).status).toBe(200); expect((await send(b.id)).status).toBe(200)
    const now = await items()
    expect(now.map((i) => [i.status, i.proofs.length])).toEqual([["PROOF_SENT", 1], ["PROOF_SENT", 2]])
    expect(now[0].proofs[0].fileName).toBe("receipt.pdf")
    expect((await removeIt(now[1].proofs[1].id)).status).toBe(200)
    expect(state.files.size).toBe(2)
  })

  it("opens a proof only for the person and the admins, and writes down an admin", async () => {
    state.today = "2027-01-20"
    const id = (await items())[0].proofs[0].id
    for (const [k, status] of [["asha", 200], ["ben", 404], ["lead", 404], ["hrm", 404], ["admin", 200]] as const) {
      as(k); const res = await openIt(id); expect(res.status, k).toBe(status)
      if (status === 200) expect([await res.text(), res.headers.get("content-disposition"), res.headers.get("cache-control")]).toEqual(["%PDF-1.4 test", "inline; filename*=UTF-8''receipt.pdf", "private, no-store"])
      if (k !== "asha") expect((await removeIt(id)).status, k).toBe(404) // also an admin cannot remove it
    }
    expect((await db.auditLog.findMany({ where: { orgId, action: "payroll.openProof" } })).map((l) => l.userId)).toEqual([people.admin.userId])
  })

  it("is decided by an admin, never for the own entries, and only once per version", async () => {
    const [a, b] = await items()
    for (const k of ["asha", "lead", "hrm"]) { as(k); expect((await decide(a, "100000")).message).toBe(NO) }
    as("admin")
    expect((await decide(a, "100000.01")).message).toBe("You cannot accept more than the person declared")
    expect((await decide(a, "60000")).message).toBe("Write why you do not accept all of it")
    await ok(decide(a, "60000", "One receipt is missing"))
    expect((await decide(a, "0", "Old page")).message).toBe("This entry was just changed. Reload the page.")
    await ok(decide(b, "240000"))
    expect((await db.taxDeclaration.findFirstOrThrow({ where: { orgId } })).status).toBe("CONSIDERED")
    const notes = await db.notification.findMany({ where: { orgId, userId: people.asha.userId } })
    expect(notes.map((n) => [n.title, n.link])).toEqual([["HR did not accept all of a tax saving", `/${slug}/my-pay/tax`]])
    await calculateMonth()
    expect(await taxOf("asha")).toMatchObject({ exemptions: "219000.00" }) // 60,000 + own PF 9,000 + rent 1,50,000
    // An admin's own declaration needs another admin
    as("admin"); state.today = "2027-01-10"; await ok(save({ items: [INVEST] }))
    const own = (await items("admin"))[0]
    expect((await decide(own, "100000")).message).toBe(SELF)
    as("boss"); await ok(decide(own, "0", "No proof"))
    as("asha"); state.today = "2027-01-20"; expect((await send(b.id)).status).toBe(409) // accepted in full
  })

  it("asks HR again when an accepted entry changes, and removes the files of a deleted one", async () => {
    as("asha")
    const [a, b] = await items()
    await ok(save({ items: [{ ...INVEST, id: a.id }, { ...RENT, id: b.id }] })) // nothing changed
    expect((await items()).map((i) => i.status)).toEqual(["ACCEPTED", "ACCEPTED"])
    await ok(save({ submit: false, items: [{ ...INVEST, amount: "150000", id: a.id }] }))
    expect((await items()).map((i) => [i.status, i.accepted, i.reason])).toEqual([["PROOF_SENT", null, null]])
    expect((await db.taxDeclaration.findFirstOrThrow({ where: { orgId, employeeId: people.asha.employeeId } })).status).toBe("SUBMITTED") // not a draft again
    expect(state.files.size).toBe(1)
    const admin = (await import("@/server/payroll/runs"))
    const { payrollRead } = await import("@/server/payroll/guard")
    as("admin"); expect((await payrollRead(slug, "getRun", (c) => admin.getRun(c, "2027-01", { page: 1 }))).run!.changed).toBe(true)
  })

  it("lets only HR enter pay of an earlier employer, and not the own", async () => {
    const { savePreviousIncome } = await pay(), d = { employeeId: people.ben.employeeId, taxYear: "2026-27", employerName: "Old Co", taxableIncome: "300000", taxDeducted: "20000", providentFund: "9000", professionalTax: "600" }
    as("ben"); expect((await savePreviousIncome(slug, d)).message).toBe(NO)
    as("admin"); expect((await savePreviousIncome(slug, { ...d, employeeId: people.admin.employeeId })).message).toBe(SELF)
    expect((await savePreviousIncome(slug, { ...d, taxDeducted: "300001" })).message).toBe("The tax cannot be more than the pay")
    await ok(savePreviousIncome(slug, d))
    await calculateMonth()
    expect(((await row("ben")).inputCopy as unknown as InputCopy).input.tax).toMatchObject({ paidBefore: "1650000.00", taxBefore: "129350.00" })
    as("ben"); expect((await declaration()).incomes).toMatchObject([{ employerName: "Old Co", taxDeducted: "20000.00" }])
    const id = (await db.previousEmployerIncome.findFirstOrThrow({ where: { orgId } })).id
    as("admin"); expect((await savePreviousIncome(slug, { ...d, id, employeeId: people.asha.employeeId, remove: true })).message).toBe("Not found")
    await ok(savePreviousIncome(slug, { ...d, id, remove: true }))
    expect(await db.previousEmployerIncome.count({ where: { orgId } })).toBe(0)
  })

  // ---- Payslips

  it("keeps the bonus of a locked month in the comparison, and says when earlier pay is missing", async () => {
    const bonus = await db.salaryComponent.create({ data: { orgId, code: "BONUS", name: "Bonus", kind: "EARNING", wageClass: "EXCLUDED", taxable: true } })
    await db.payrollInput.create({ data: { orgId, periodId, employeeId: people.ben.employeeId, componentId: bonus.id, amount: 25000, createdById: people.admin.userId } })
    as("ben"); const before = (await declaration()).compare!
    expect(before.new!.income).toBe("1750000.00")
    await lockMonth()
    as("ben"); expect((await declaration()).compare).toEqual(before)
    const old = await db.taxLedger.findFirstOrThrow({ where: { orgId, employeeId: people.ben.employeeId, source: "IMPORT" } })
    await db.taxLedger.delete({ where: { id: old.id } }); expect((await declaration()).compare!.complete).toBe(false); await db.taxLedger.create({ data: old })
    as("boss"); await ok((await runs()).unlockPayroll(slug, { ...(await step()), reason: "Test" }))
  })

  it("is published only after the lock, by an admin, for one person or for all", async () => {
    await calculateMonth()
    const { publishPayslips } = await pay(), runId = (await run()).id
    as("admin"); expect((await publishPayslips(slug, { runId })).message).toBe("First lock the month")
    await lockMonth()
    for (const k of ["hrm", "lead", "asha"]) { as(k); expect((await publishPayslips(slug, { runId })).message).toBe(NO) }
    const id = (await row("asha")).id
    as("asha"); expect([(await pdf(id)).status, (await mine()).payslips.length]).toEqual([404, 0]) // not published
    as("admin"); expect((await pdf(id)).status).toBe(200) // an admin may check it first
    expect((await publishPayslips(slug, { runId, employeeIds: [people.asha.employeeId] })).message).toBe("1 payslip is published")
    expect((await publishPayslips(slug, { runId, employeeIds: [people.asha.employeeId] })).message).toBe("This payslip is already published")
    as("ben"); expect((await mine()).payslips).toEqual([])
    as("admin"); const both = await Promise.all([publishPayslips(slug, { runId }), publishPayslips(slug, { runId })])
    expect(both.map((r) => r.message).sort()).toEqual(["5 payslips are published", "All payslips of this month are already published"])
    const notes = await db.notification.findMany({ where: { orgId, title: { contains: "payslip" } } })
    expect(notes).toHaveLength(6)
    for (const n of notes) { expect(n.title).toBe("Your payslip of January 2027 is ready"); expect(n.title + n.body).not.toMatch(/₹|\d{5,}/) }
  })

  it("shows every person only the own payslip", async () => {
    const ids = Object.fromEntries(await Promise.all(Object.keys(people).map(async (k) => [k, (await row(k)).id] as const)))
    for (const k of ["asha", "ben", "lead", "hrm"]) {
      as(k)
      expect((await mine()).payslips.map((p) => p.id)).toEqual([ids[k]])
      for (const other of Object.keys(people)) expect((await pdf(ids[other])).status, `${k} opens ${other}`).toBe(other === k ? 200 : 404)
    }
    expect(await db.auditLog.count({ where: { orgId, action: "payroll.downloadPayslip", userId: { in: [people.asha.userId, people.lead.userId] } } })).toBe(0)
    as("boss"); await pdf(ids.asha)
    expect(await db.auditLog.findFirst({ where: { orgId, action: "payroll.downloadPayslip", userId: people.boss.userId } })).toMatchObject({ entityId: ids.asha })
    const other = await db.organization.create({ data: { name: "other", slug: `${slug}-x` } })
    state.actor = { ...people.boss, orgId: other.id, signedInAt: Date.now() }
    expect((await pdf(ids.asha)).status).toBe(404)
  })

  it("adds up, hides a component without losing its amount, and is a real PDF", async () => {
    const { payrollRead } = await import("@/server/payroll/guard"), { payslipOf } = await import("@/server/payroll/payslips"), r = await row("asha")
    as("asha")
    const p = await payrollRead(slug, "downloadPayslip", (c) => payslipOf(c, { runEmployeeId: r.id })), total = (l: { amount: string }[]) => l.reduce((a, x) => a + Number(x.amount) * 100, 0) / 100
    expect(JSON.stringify(p)).not.toContain("Secret")
    expect(p.earnings).toContainEqual({ name: "Other pay", amount: "37500.00" })
    expect([total(p.earnings), total(p.deductions)]).toEqual([Number(p.gross), Number(p.totalDeductions)])
    expect(Number(p.gross) - Number(p.totalDeductions)).toBe(Number(p.net))
    expect((await mine()).years).toMatchObject([{ year: "2026-27", months: 1, gross: "150000.00", net: p.net }])
    const res = await pdf(r.id, "&download=1"), bytes = Buffer.from(await res.arrayBuffer())
    expect([res.headers.get("content-type"), res.headers.get("content-disposition"), res.headers.get("cache-control")]).toEqual(["application/pdf", `attachment; filename*=UTF-8''Payslip%202027-01%20asha-${stamp}.pdf`, "private, no-store"])
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-")
    expect(bytes.byteLength).toBeGreaterThan(5000)
  })

  it("is taken back when the month is unlocked", async () => {
    const id = (await row("asha")).id
    as("boss")
    const r = await ok((await runs()).unlockPayroll(slug, { ...(await step()), reason: "Wrong bonus" }))
    expect(r.message).toContain("6 payslips are taken back")
    expect(await db.payslip.count({ where: { orgId } })).toBe(0)
    as("asha"); expect([(await pdf(id)).status, (await mine()).payslips.length]).toEqual([404, 0])
    const log = await db.auditLog.findFirstOrThrow({ where: { orgId, action: "payroll.unlockRun" }, orderBy: { createdAt: "desc" } })
    expect(JSON.stringify(log)).toContain('"payslipsTakenBack":6')
    await lockMonth() // and can be published again
    as("admin"); expect((await (await pay()).publishPayslips(slug, { runId: (await run()).id })).message).toBe("6 payslips are published")
  })
})
