// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// Months, one-time inputs, import and loss of pay, through the real server actions.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { addMonths } from "@/lib/payroll/dates"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const state = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => ({ requireActor: async () => state.actor, isAuthError: () => false, isServiceError: () => false }))
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

type P = Actor & { employeeId: string; code: string }
const stamp = Date.now(), slug = `vitest-mon-${stamp}`, NO = "You do not have permission to do this"
const people: Record<string, P> = {}, ids: Record<string, string> = {}
const as = (k: string) => { state.actor = people[k] }
const act = () => import("@/server/actions/payroll/months")
const iso = (d: Date) => d.toISOString().slice(0, 10)
const month = addMonths(iso(new Date()).slice(0, 7), 1), next = addMonths(month, 1), day = (m: string, d: string) => `${m}-${d}`
let periodId = "", orgId = ""
const view = async (f: object = {}, m = month) => {
  const { lopReport } = await import("@/server/loss-of-pay"), { payrollRead } = await import("@/server/payroll/guard"), { listInputs } = await import("@/server/payroll/months")
  const lop = (await lopReport(state.actor as Actor, { month: m })).lines
  return payrollRead(slug, "listInputs", (c) => listInputs(c, { month: m, lop }, { page: 1, ...f }))
}
const row = async (k: string) => (await view()).rows.find((r) => r.id === people[k].employeeId)
const save = async (k: string, component: string, value: object, more: object = {}) => (await act()).savePayrollInput(slug, { periodId, employeeId: people[k].employeeId, componentId: ids[component], note: "Test input", ...value, ...more })
const load = async (rows: object[], dryRun: boolean) => (await act()).importPayrollInputs(slug, { periodId, dryRun, rows })
const line = (k: string, component: string, amount = "", hours = "") => ({ employeecode: people[k].code, component, amount, hours, reason: "From a file" })
const setDates = (cutoff: Date, status = "OPEN") => db.$executeRaw`UPDATE payroll_periods SET "cutoffDate" = ${cutoff}, status = ${status}::"PayrollPeriodStatus" WHERE id = ${periodId}`

describe.skipIf(!enabled)("Payroll months", () => {
  beforeAll(async () => {
    const org = await db.organization.create({ data: { name: "months", slug } }), place = await db.location.create({ data: { orgId: org.id, name: "Pune", city: "Pune", state: "MH" } })
    orgId = org.id
    const add = async (k: string, role: Role, more: object = {}) => {
      const user = await db.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId, userId: user.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", joinDate: new Date("2026-01-01"), locationId: place.id, ...more } })
      people[k] = { userId: user.id, orgId, orgSlug: slug, role, employeeId: e.id, code: e.employeeCode }
    }
    await add("boss", "SUPER_ADMIN"); await add("admin", "HR_ADMIN"); await add("hrm", "HR_MANAGER"); await add("asha", "EMPLOYEE"); await add("ben", "EMPLOYEE", { locationId: null })
    await add("contractor", "EMPLOYEE", { employmentType: "CONTRACT" }); await add("later", "EMPLOYEE", { joinDate: new Date(day(next, "01")) }); await add("left", "EMPLOYEE", { exitDate: new Date("2026-02-01"), status: "SEPARATED" })
    await add("leaver", "EMPLOYEE", { exitDate: new Date(day(month, "10")), status: "SEPARATED" })
  })
  beforeEach(() => as("admin"))
  afterAll(() => db.$disconnect())

  it("opens months one after the other, with correct dates", async () => {
    const { openPayrollMonth: open } = await act(), dates = (m: string) => ({ month: m, cutoffDate: day(m, "25"), payDate: day(addMonths(m, 1), "01"), change: false })
    for (const k of ["hrm", "asha"]) { as(k); expect(await open(slug, dates(month))).toEqual({ ok: false, message: NO }) }
    as("admin")
    expect(await open(slug, { ...dates(month), payDate: day(month, "20") })).toMatchObject({ ok: false, fieldErrors: { payDate: "The pay day cannot be before the cut-off date" } })
    expect(await open(slug, dates("2026-03"))).toMatchObject({ ok: false })
    expect(await open(slug, dates(addMonths(month, 8)))).toMatchObject({ ok: false })
    expect((await open(slug, dates(month))).ok).toBe(true)
    expect(await open(slug, dates(month))).toMatchObject({ ok: false, message: expect.stringContaining("already open") })
    expect(await open(slug, dates(addMonths(month, 2)))).toMatchObject({ ok: false, message: expect.stringContaining("Months cannot be left out") })
    expect((await open(slug, { ...dates(month), cutoffDate: day(month, "26"), change: true })).ok).toBe(true)
    const v = await view()
    expect(v.period).toMatchObject({ month, cutoffDate: day(month, "26"), state: "OPEN" })
    periodId = v.period.id
  })

  it("lists everybody who works in the month, with what is missing", async () => {
    const v = await view()
    expect(v.rows.map((r) => r.name.split(" ")[0]).sort()).toEqual(["admin", "asha", "ben", "boss", "hrm", "leaver"]) // no contractor, nobody before or after
    expect((await row("ben"))!.notes.map((n) => n.text)).toEqual(["No approved salary", "The state of work is missing"])
    expect((await row("leaver"))!.notes).toContainEqual({ problem: false, text: "Leaves on", day: day(month, "10") })
    expect((await view({ search: "ASHA" })).rows).toHaveLength(1)
  })

  it("adds the usual components once, and saves amounts", async () => {
    const { addOneTimeComponents } = await act()
    await db.salaryComponent.create({ data: { orgId, code: "BASIC", name: "Basic", kind: "EARNING", active: false } })
    expect(await addOneTimeComponents(slug)).toMatchObject({ ok: true, message: "4 components added" })
    expect((await addOneTimeComponents(slug)).message).toBe("These components are already there")
    for (const c of await db.salaryComponent.findMany({ where: { orgId } })) ids[c.code] = c.id
    expect((await save("asha", "BONUS", { amount: "25000.50" })).ok).toBe(true)
    expect((await save("asha", "OTHER_DEDUCTION", { amount: "1000" })).ok).toBe(true)
    expect(await save("asha", "BONUS", { amount: "5" })).toMatchObject({ ok: false, message: expect.stringContaining("already has Bonus") })
    expect((await save("asha", "BASIC", { amount: "5" })).ok).toBe(false)
    const v = await view()
    expect(v.totals).toMatchObject({ earnings: "25000.50", deductions: "1000.00", hours: "0" })
    expect((await view({ show: "INPUTS" })).rows).toHaveLength(1)
    expect(await db.auditLog.count({ where: { orgId, action: "payroll.saveInput" } })).toBe(2)
  })

  it("refuses the own salary, strangers and people outside the month", async () => {
    expect(await save("admin", "BONUS", { amount: "5" })).toMatchObject({ ok: false, message: "You cannot do this for yourself. Ask another admin." })
    for (const k of ["contractor", "later", "left"]) expect(await save(k, "BONUS", { amount: "5" })).toMatchObject({ ok: false, message: "This person is not paid here in this month" })
    expect((await save("leaver", "BONUS", { amount: "5" })).ok).toBe(true)
    for (const k of ["hrm", "asha"]) { as(k); expect(await save("ben", "BONUS", { amount: "5" })).toEqual({ ok: false, message: NO }) }
  })

  it("takes hours only for overtime, and only after the settings", async () => {
    expect(await save("ben", "BONUS", { hours: "3" })).toMatchObject({ ok: false, message: expect.stringContaining("Only Overtime") })
    expect(await save("ben", "OVERTIME", { hours: "3" })).toMatchObject({ ok: false, message: expect.stringContaining("First set the overtime values") })
    const { savePayrollSettings } = await import("@/server/actions/payroll/settings"), base = { onePersonApproval: false, changeWarningPct: "10" }
    as("boss"); state.actor = { ...people.boss, signedInAt: Date.now() }
    expect((await savePayrollSettings(slug, { ...base, overtimeHours: "8", overtimeTimes: null })).ok).toBe(false)
    expect((await savePayrollSettings(slug, { ...base, overtimeHours: "8", overtimeTimes: "2" })).ok).toBe(true)
    as("admin")
    expect((await save("ben", "OVERTIME", { hours: "7.5" })).ok).toBe(true)
    expect((await view()).totals.hours).toBe("7.5")
  })

  it("changes and removes an input, and keeps the history", async () => {
    const { removePayrollInput } = await act(), id = (await row("asha"))!.inputs.find((i) => i.name === "Bonus")!.id
    expect((await save("asha", "BONUS", { amount: "30000" }, { inputId: id })).ok).toBe(true)
    expect((await save("ben", "BONUS", { amount: "1" }, { inputId: id })).ok).toBe(false) // not of this person
    expect(await db.auditLog.findFirst({ where: { orgId, entityId: id }, orderBy: { createdAt: "desc" } })).toMatchObject({ before: { amount: "25000.50" }, after: { amount: "30000.00" } })
    expect((await removePayrollInput(slug, { inputId: id, reason: "" })).ok).toBe(false)
    expect((await removePayrollInput(slug, { inputId: id, reason: "Wrong person" })).ok).toBe(true)
    expect((await removePayrollInput(slug, { inputId: id, reason: "Wrong person" })).ok).toBe(false)
    expect((await row("asha"))!.inputs.map((i) => i.name)).toEqual(["Other deduction"])
    expect(await db.payrollInput.findUnique({ where: { id } })).toMatchObject({ status: "CANCELLED", cancelReason: "Wrong person" })
  })

  it("shows an HR manager the rows without any amount", async () => {
    as("hrm")
    const v = await view(), all = JSON.stringify(v)
    expect(v.totals).toMatchObject({ earnings: null, deductions: null, reimbursements: null })
    expect(v.rows.find((r) => r.id === people.asha.employeeId)!.inputs).toMatchObject([{ name: "Other deduction", amount: null, note: null }])
    expect(all).not.toMatch(/"1000(\.00)?"/) // an id can contain 1000
    as("asha")
    await expect(view()).rejects.toThrow(NO)
  })

  it("imports all rows or none", async () => {
    const before = await db.payrollInput.count({ where: { orgId } })
    const bad = await load([line("asha", "bonus", "₹1,00,000"), line("asha", "BONUS", "5"), line("admin", "Bonus", "5"), line("contractor", "Bonus", "5"), line("ben", "Basic", "5"), line("ben", "overtime", "", "2")], false)
    expect(bad.ok && bad.data!.errors.map((e) => e.row)).toEqual([3, 4, 5, 6, 7]) // twice, yourself, not paid here, in the salary, already there
    expect(await load([{ ...line("asha", "Bonus"), amount: "5", hours: "5" }], true)).toMatchObject({ ok: false, fieldErrors: { "rows.0": "Enter an amount or hours, not both" } })
    const good = [line("asha", "bonus", "₹1,00,000"), line("ben", "Incentive", "2500.75")]
    expect(await load(good, true)).toMatchObject({ ok: true, data: { saved: 0, errors: [] } })
    expect(await db.payrollInput.count({ where: { orgId } })).toBe(before)
    expect(await load(good, false)).toMatchObject({ ok: true, message: "2 rows saved" })
    expect(await load(good, false)).toMatchObject({ ok: true, data: { saved: 0 } }) // the same file again
    expect(await db.payrollInput.count({ where: { orgId } })).toBe(before + 2)
  })

  it("saves an input once when two people click together", async () => {
    const r = await Promise.all([save("ben", "BONUS", { amount: "1" }), save("ben", "BONUS", { amount: "2" })])
    expect(r.filter((x) => x.ok)).toHaveLength(1)
  })

  it("brings unpaid days from the leave module", async () => {
    const { adjustLop, undoLopAdjustment } = await import("@/server/actions/loss-of-pay"), days = (n: number) => adjustLop(slug, { employeeId: people.asha.employeeId, month, days: n, reason: "Agreed" })
    expect((await days(2.5)).ok).toBe(true)
    expect(await row("asha")).toMatchObject({ unpaid: 2.5 })
    expect((await view({ show: "UNPAID" })).totals).toMatchObject({ unpaidPeople: 1, unpaidDays: 2.5 })
    // After closing, HR cannot change the days of this month
    const { closePayrollInputs } = await act()
    expect((await closePayrollInputs(slug, { periodId, closed: true })).ok).toBe(true)
    expect(await days(1)).toMatchObject({ ok: false, message: expect.stringContaining("Payroll has closed") })
    const a = await db.lopAdjustment.findFirstOrThrow({ where: { orgId } })
    expect((await undoLopAdjustment(slug, a.id)).ok).toBe(false)
    expect((await adjustLop(slug, { employeeId: people.asha.employeeId, month: next, days: 1, reason: "Next month" })).ok).toBe(true)
  })

  it("stops inputs after closing and after the cut-off date", async () => {
    const { closePayrollInputs: close, openPayrollMonth: open, removePayrollInput } = await act(), id = (await row("ben"))!.inputs[0].id, yesterday = new Date(Date.now() - 2 * 86400000)
    expect(await save("asha", "INCENTIVE", { amount: "5" })).toMatchObject({ ok: false, message: expect.stringContaining("are closed") })
    expect((await removePayrollInput(slug, { inputId: id, reason: "Too late" })).ok).toBe(false)
    expect((await load([line("asha", "Incentive", "5")], false)).ok).toBe(false)
    expect((await open(slug, { month, cutoffDate: day(month, "20"), payDate: day(next, "01"), change: true })).ok).toBe(false)
    expect((await close(slug, { periodId, closed: true })).ok).toBe(false)
    await setDates(yesterday, "INPUTS_CLOSED")
    expect(await close(slug, { periodId, closed: false })).toMatchObject({ ok: false, fieldErrors: { cutoffDate: "Choose today or a later day" } })
    expect((await close(slug, { periodId, closed: false, cutoffDate: day(month, "27") })).ok).toBe(true)
    expect((await save("asha", "INCENTIVE", { amount: "5" })).ok).toBe(true)
    await setDates(yesterday)
    expect((await view()).period.state).toBe("PAST_CUTOFF")
    expect(await save("leaver", "INCENTIVE", { amount: "5" })).toMatchObject({ ok: false, message: expect.stringContaining("cut-off date") })
    await setDates(new Date(day(month, "25")))
  })

  it("keeps everything fixed after a payroll was sent for approval", async () => {
    const run = await db.payrollRun.create({ data: { orgId, periodId, preparedById: people.admin.userId, status: "SUBMITTED", submittedAt: new Date() } })
    expect(await save("leaver", "INCENTIVE", { amount: "5" })).toMatchObject({ ok: false, message: "The payroll of this month was already sent for approval" })
    expect(run.periodId).toBe(periodId)
  })

  it("does not reach another company", async () => {
    const other = await db.organization.create({ data: { name: "other", slug: `${slug}-x` } }), old = state.actor
    state.actor = { ...people.boss, orgId: other.id }
    const { closePayrollInputs } = await act()
    expect(await closePayrollInputs(slug, { periodId, closed: true })).toMatchObject({ ok: false, message: "Not found" })
    expect((await save("asha", "INCENTIVE", { amount: "5" })).ok).toBe(false)
    state.actor = old
  })
})
