// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// Structures, salaries, approval and import, through the real server actions.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const state = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => ({ requireActor: async () => state.actor, isAuthError: () => false, isServiceError: () => false }))
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

type P = Actor & { employeeId: string; code: string }
const stamp = Date.now(), slug = `vitest-sal-${stamp}`
const people: Record<string, P> = {}
const as = (k: string) => { state.actor = people[k] }
const act = () => import("@/server/actions/payroll/salaries")
const guard = () => import("@/server/payroll/guard")
const service = () => import("@/server/payroll/salaries")
const structures = async () => (await guard()).payrollRead(slug, "listStructures", (await import("@/server/payroll/structures")).listStructures)
const list = async (f: object = {}) => { const s = await service(); return (await guard()).payrollRead(slug, "listSalaries", (c) => s.listSalaries(c, { page: 1, ...f })) }
const history = async (k: string) => { const r = await (await act()).openSalary(slug, { employeeId: people[k].employeeId }); return r.ok ? r.data! : r.message }
const spans = async (k: string) => { const h = await history(k); return typeof h === "string" ? h : h.salaries.filter((s) => s.status === "APPROVED").map((s) => `${s.ctc} ${s.from} ${s.to}`) }
let structureId = ""
const send = async (k: string, ctcYear: string, effectiveFrom: string, more: object = {}) => (await act()).sendSalary(slug, { employeeId: people[k].employeeId, structureId, ctcYear, effectiveFrom, reason: "Test revision", ...more })
const waitingId = async (k: string) => (await db.$queryRaw<{ id: string }[]>`SELECT id FROM salary_assignments WHERE "employeeId" = ${people[k].employeeId} AND status = 'PENDING'`)[0]?.id
const decide = async (k: string, approve = true, note = "Not correct") => (await act()).decideSalaryRequests(slug, { assignmentIds: [await waitingId(k)], approve, note })
const give = async (k: string, ctc: string, from: string) => { as("admin"); expect((await send(k, ctc, from)).message).toContain("sent for approval"); as("boss"); expect((await decide(k)).message).toContain("approved") }

describe.skipIf(!enabled)("Salaries", () => {
  beforeAll(async () => {
    const org = await db.organization.create({ data: { name: "salaries", slug } })
    const add = async (k: string, role: Role, more: object = {}) => {
      const user = await db.user.create({ data: { orgId: org.id, email: `${k}-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId: org.id, userId: user.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", joinDate: new Date("2026-06-01"), ...more } })
      people[k] = { userId: user.id, orgId: org.id, orgSlug: slug, role, employeeId: e.id, code: e.employeeCode }
    }
    await add("boss", "SUPER_ADMIN"); await add("admin", "HR_ADMIN"); await add("hrm", "HR_MANAGER")
    for (const k of ["asha", "ben", "chris", "dev"]) await add(k, "EMPLOYEE", { grade: "G1" })
    await add("contractor", "EMPLOYEE", { employmentType: "CONTRACT" }); await add("nodate", "EMPLOYEE", { joinDate: null })
    await db.salaryBand.create({ data: { orgId: org.id, grade: "G1", title: "G1", minCTC: 500000, midCTC: 1000000, maxCTC: 2000000, effectiveYear: 2026 } })
    as("admin")
  })
  beforeEach(() => as("admin"))
  afterAll(() => db.$disconnect())

  it("adds the usual structure, and refuses it a second time", async () => {
    const { addStandardStructure } = await act()
    expect((await addStandardStructure(slug, { effectiveFrom: "2026-04-01", employerShareInCtc: false })).ok).toBe(true)
    expect(await addStandardStructure(slug, { effectiveFrom: "2026-04-01", employerShareInCtc: true })).toMatchObject({ ok: false, message: "This name is already used" })
    const s = await structures()
    expect(s.components.map((c) => c.code).sort()).toEqual(["BASIC", "HRA", "SPECIAL"]) // the refused call left nothing behind
    expect(s.structures[0].versions[0].lines.map((l) => `${l.code} ${l.method} ${l.value ?? ""}`)).toEqual(["BASIC PERCENT_OF_CTC 50", "HRA PERCENT_OF_COMPONENT 50", "SPECIAL REMAINDER "])
    structureId = s.structures[0].id
  })

  it("keeps component codes safe", async () => {
    const { savePayComponent } = await act(), base = { name: "Meal", kind: "EARNING", taxable: true, wageClass: "EXCLUDED", reducedByLop: true, onPayslip: true, active: true }
    expect(await savePayComponent(slug, { ...base, code: "INCOME_TAX" })).toMatchObject({ ok: false, fieldErrors: { code: "Choose another code" } })
    expect(await savePayComponent(slug, { ...base, code: "basic" })).toMatchObject({ ok: false, message: "This code is already used" })
    expect((await savePayComponent(slug, { ...base, code: "MEAL" })).ok).toBe(true)
    const { components } = await structures(), basic = components.find((c) => c.code === "BASIC")!, values = { ...basic, used: undefined }
    expect(await savePayComponent(slug, { ...values, code: "BASE" })).toMatchObject({ message: "The code cannot change. Old payslips use it" })
    expect((await savePayComponent(slug, { ...values, kind: "REIMBURSEMENT" })).ok).toBe(false)
    expect((await savePayComponent(slug, { ...values, active: false })).message).toContain("A structure uses this component")
    expect((await savePayComponent(slug, { ...values, name: "Basic pay" })).ok).toBe(true)
  })

  it("previews a month to the paisa and warns about the band", async () => {
    const { previewNewSalary, previewStructureLines } = await act(), input = { employeeId: people.asha.employeeId, structureId, effectiveFrom: "2026-11-01" }
    const r = await previewNewSalary(slug, { ...input, ctcYear: "2400000" })
    expect(r).toMatchObject({ ok: true, data: { ctc: "2400000.00", change: null, warnings: ["Outside the salary band of grade G1"], gross: "200000.00", pfEmployee: "3000.00", pfEmployer: "3250.00", employerCost: "203250.00" } })
    expect(await previewNewSalary(slug, { ...input, raisePercent: "8" })).toMatchObject({ ok: false, fieldErrors: { raisePercent: "No salary before this date" } })
    expect((await previewNewSalary(slug, { ...input, effectiveFrom: "2026-05-01", ctcYear: "900000" })).message).toContain("joined on 2026-06-01")
    const s = await structures(), id = (code: string) => s.components.find((c) => c.code === code)!.id
    const bad = [{ componentId: id("HRA"), method: "PERCENT_OF_COMPONENT", value: "50", basedOnCode: "BASIC" }, { componentId: id("BASIC"), method: "REMAINDER", value: null, basedOnCode: null }]
    expect(await previewStructureLines(slug, { lines: bad, ctcYear: "900000", on: "2026-11-01" })).toMatchObject({ ok: false, fieldErrors: { HRA: "BASIC must come before this component" } })
    expect(await db.auditLog.count({ where: { orgId: people.boss.orgId, action: "payroll.previewStructure" } })).toBe(0)
  })

  it("needs a second person, and nobody touches the own salary", async () => {
    expect((await send("asha", "1200000", "2026-06-01")).ok).toBe(true)
    expect((await decide("asha")).message).toBe("You do not have permission to do this") // only a Super Admin approves
    expect((await list()).mayDecide).toBe(false)
    expect((await send("admin", "9900000", "2026-06-01")).message).toBe("You cannot do this for yourself. Ask another admin.")
    as("hrm")
    expect((await decide("asha")).ok).toBe(false)
    expect((await send("asha", "1200000", "2026-06-01")).ok).toBe(false)
    as("boss")
    expect((await send("admin", "1500000", "2026-06-01")).ok).toBe(true)
    expect((await decide("admin")).message).toBe("Another person must do this, because you prepared it.")
    expect((await list()).mayDecide).toBe(true)
    as("admin"); await send("boss", "1500000", "2026-06-01")
    as("boss"); expect((await decide("boss")).message).toContain("for yourself")
    as("admin"); expect((await (await act()).takeBackSalary(slug, { assignmentId: await waitingId("boss") })).ok).toBe(true)
    as("boss")
    expect((await decide("asha")).message).toBe("Salary of asha Test approved")
    expect(await spans("asha")).toEqual(["1200000.00 2026-06-01 null"])
    const row = await db.auditLog.findFirstOrThrow({ where: { orgId: people.boss.orgId, action: "payroll.decideSalary" } })
    expect(row).toMatchObject({ userId: people.boss.userId, entityId: people.asha.employeeId, after: { status: "APPROVED", ctcYear: "1200000.00", madeBy: people.admin.userId } })
  })

  it("closes the earlier salary, also when the new one lies between two others", async () => {
    await give("asha", "1500000", "2026-12-01")
    expect(await spans("asha")).toEqual(["1500000.00 2026-12-01 null", "1200000.00 2026-06-01 2026-11-30"])
    await give("asha", "1300000", "2026-09-01")
    expect(await spans("asha")).toEqual(["1500000.00 2026-12-01 null", "1300000.00 2026-09-01 2026-11-30", "1200000.00 2026-06-01 2026-08-31"])
    as("admin")
    expect((await send("asha", "1400000", "2026-09-01")).message).toContain("already an approved salary from this date")
  })

  it("raises by a percentage and keeps amounts set by hand", async () => {
    await give("ben", "1000000", "2026-06-01")
    as("admin")
    expect((await (await act()).sendSalary(slug, { employeeId: people.ben.employeeId, structureId, raisePercent: "7.5", effectiveFrom: "2027-01-01", reason: "Yearly revision", overrides: [{ code: "HRA", amount: "20000" }] })).ok).toBe(true)
    as("boss"); await decide("ben")
    const h = await history("ben")
    expect(typeof h !== "string" && h.salaries[0]).toMatchObject({ ctc: "1075000.00", lines: expect.arrayContaining([expect.objectContaining({ code: "HRA", amount: "20000.00", overridden: true })]) })
  })

  it("replaces, takes back and rejects a request, and lets only one decision count", async () => {
    await send("chris", "800000", "2026-06-01"); await send("chris", "850000", "2026-06-01")
    expect(await db.$queryRaw`SELECT count(*)::int AS n FROM salary_assignments WHERE "employeeId" = ${people.chris.employeeId} AND status = 'PENDING'`).toEqual([{ n: 1 }])
    const { takeBackSalary, decideSalaryRequests } = await act(), id = await waitingId("chris")
    expect((await takeBackSalary(slug, { assignmentId: id })).ok).toBe(true)
    expect((await takeBackSalary(slug, { assignmentId: id })).message).toContain("already decided")
    await send("chris", "900000", "2026-06-01")
    as("boss")
    expect(await decide("chris", false, "")).toMatchObject({ ok: false, fieldErrors: { note: "Write why you reject it" } })
    expect((await decide("chris", false)).message).toContain("rejected")
    as("admin"); await send("chris", "900000", "2026-06-01"); as("boss")
    const again = await waitingId("chris")
    const both = await Promise.all([1, 2].map(() => decideSalaryRequests(slug, { assignmentIds: [again], approve: true })))
    expect(both.filter((r) => r.ok)).toHaveLength(1)
    expect(await spans("chris")).toEqual(["900000.00 2026-06-01 null"])
  })

  it("makes a new version for new salaries only", async () => {
    const { saveSalaryStructure, previewNewSalary } = await act(), s = (await structures()).structures[0]
    const lines = s.versions[0].lines.map((l) => ({ componentId: l.componentId, method: l.method, value: l.code === "BASIC" ? "60" : l.value, basedOnCode: l.basedOnCode }))
    expect((await saveSalaryStructure(slug, { structureId: s.id, name: "Standard", effectiveFrom: "2026-04-01", lines })).message).toContain("Choose a date after")
    expect((await saveSalaryStructure(slug, { structureId: s.id, name: "Standard", effectiveFrom: "2027-04-01", lines })).message).toBe("Version 2 of Standard saved")
    const basic = async (effectiveFrom: string) => { const r = await previewNewSalary(slug, { employeeId: people.dev.employeeId, structureId, ctcYear: "1200000", effectiveFrom }); return r.ok ? r.data!.lines[0].amount : r.message }
    expect([await basic("2027-03-31"), await basic("2027-04-01")]).toEqual(["50000.00", "60000.00"])
    expect((await structures()).structures[0].versions.map((v) => [v.version, v.people])).toEqual([[2, 0], [1, 3]])
  })

  it("imports all rows or none", async () => {
    const { importSalaries } = await act(), row = (k: string, ctcyear: string, more: object = {}) => ({ employeecode: people[k].code, ctcyear, effectivefrom: "2027-04-01", reason: "Yearly revision", ...more })
    const bad = await importSalaries(slug, { dryRun: false, rows: [row("asha", "16,00,000"), row("asha", "1"), row("admin", "9900000"), row("ben", "1200000"), row("contractor", "500000"), row("nodate", "500000"), row("chris", "950000", { structure: "None" })] })
    expect(bad).toMatchObject({ ok: true, data: { saved: 0 } })
    expect(bad.ok && bad.data!.errors.map((e) => `${e.row} ${e.message.slice(0, 22)}`)).toEqual(["3 This person is in the ", "4 You cannot do this for", "5 Has amounts that were ", "6 No employee with the c", "7 Has no joining date", "8 No structure with the "])
    expect(await waitingId("asha")).toBeUndefined()
    const good = [row("asha", "16,00,000"), row("dev", "700000")]
    expect(await importSalaries(slug, { dryRun: true, rows: good })).toMatchObject({ data: { saved: 0, errors: [], lines: [{ before: "1500000.00", after: "1600000.00", change: "+6.7%" }, { before: null, change: null }] } })
    expect(await waitingId("asha")).toBeUndefined()
    expect(await importSalaries(slug, { dryRun: false, rows: good })).toMatchObject({ message: "2 salaries sent for approval", data: { saved: 2 } })
    as("boss")
    const ids = [await waitingId("asha"), await waitingId("dev")]
    expect((await (await act()).decideSalaryRequests(slug, { assignmentIds: ids, approve: true })).message).toBe("2 salaries approved")
    expect((await spans("asha"))[0]).toBe("1600000.00 2027-04-01 null")
  })

  it("lists people with filters, without contractors", async () => {
    const names = (r: Awaited<ReturnType<typeof list>>) => r.rows.map((x) => x.name.split(" ")[0])
    expect(names(await list())).toEqual(["admin", "asha", "ben", "boss", "chris", "dev", "hrm", "nodate"])
    expect(names(await list({ status: "WAITING" }))).toEqual(["admin"])
    expect(names(await list({ status: "SET" }))).toEqual(["asha", "ben", "chris", "dev"])
    expect(names(await list({ search: "AS test" }))).toEqual(["asha"])
    expect((await list()).rows[0]).toMatchObject({ self: true, waiting: { ctc: "1500000.00", by: "boss Test", mine: false } })
  })

  it("shows employees only their own approved salary, and audits an admin who looks", async () => {
    await send("chris", "990000", "2027-06-01")
    as("chris")
    const own = await history("chris")
    expect(typeof own !== "string" && own.salaries).toMatchObject([{ status: "APPROVED", ctc: "900000.00" }])
    expect(JSON.stringify(own)).not.toMatch(/reason|990000/)
    expect(await history("asha")).toBe("Not found")
    const seen = () => db.auditLog.count({ where: { orgId: people.boss.orgId, action: "payroll.getSalaryHistory", entityId: people.chris.employeeId } })
    const before = await seen()
    as("admin"); await history("chris")
    expect(await seen()).toBe(before + 1)
  })

  it("saves the payroll details of a person", async () => {
    const { savePayrollDetails } = await act(), d = { pfOption: "FULL_WAGES", pensionMember: false, esiCovered: false, hasDisability: false, workState: "MH", ptTable: "female", payrollStopped: false, stopReason: null }
    expect((await savePayrollDetails(slug, { ...d, employeeId: people.admin.employeeId })).message).toContain("for yourself")
    expect(await savePayrollDetails(slug, { ...d, employeeId: people.asha.employeeId, payrollStopped: true })).toMatchObject({ ok: false, fieldErrors: { stopReason: "Write why payroll is stopped" } })
    expect((await savePayrollDetails(slug, { ...d, employeeId: people.asha.employeeId, workState: "XX" })).ok).toBe(false)
    expect((await savePayrollDetails(slug, { ...d, employeeId: people.asha.employeeId })).ok).toBe(true)
    const h = await history("asha")
    expect(typeof h !== "string" && h.profile).toMatchObject({ pfOption: "FULL_WAGES", pensionMember: false, workState: "MH", ptTable: "female" })
  })

  it("retires a structure without touching salaries", async () => {
    const { retireSalaryStructure } = await act()
    expect((await retireSalaryStructure(slug, { structureId, retired: true })).ok).toBe(true)
    expect((await send("dev", "800000", "2027-07-01")).message).toContain("no version for this date")
    expect(await spans("dev")).toHaveLength(1)
    expect((await retireSalaryStructure(slug, { structureId, retired: false })).ok).toBe(true)
  })
})
