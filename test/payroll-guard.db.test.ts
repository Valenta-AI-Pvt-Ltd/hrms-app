// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// The payroll guard with a real database: roles, other companies, audit, and undoing on a mistake.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import { z } from "zod"
import type { Actor } from "@/lib/access"
import type { Operation } from "@/lib/payroll/operations"
import type { PayrollContext } from "@/server/payroll/guard"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const state = vi.hoisted(() => ({ actor: null as unknown, calls: true }))
vi.mock("@/lib/access", () => {
  class AuthError extends Error { name = "AuthError" }
  return {
    requireActor: async (slug: string) => {
      const a = state.actor as { orgSlug: string } | null
      if (!a) throw new AuthError("Not signed in")
      if (a.orgSlug !== slug) throw new AuthError("Not found")
      return a
    },
    isAuthError: (e: Error) => e?.name === "AuthError",
    isServiceError: () => false,
  }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => state.calls, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

type P = Actor & { employeeId: string }
const stamp = Date.now()
const people: Record<string, P> = {}
const day = (s: string) => new Date(s + "T00:00:00Z")
const guard = () => import("@/server/payroll/guard")
const actions = () => import("@/server/actions/payroll/settings")
const as = (k: string, more: Partial<Actor> = {}) => { state.actor = { ...people[k], ...more } }
const act = async (op: Operation, work: (c: PayrollContext) => Promise<unknown>) =>
  (await guard()).payrollAction(people.boss.orgSlug, op, z.unknown(), {}, async (c) => { await work(c); return { message: "done" } })
const read = async <T,>(op: Operation, work: (c: PayrollContext) => Promise<T>) => (await guard()).payrollRead(people.boss.orgSlug, op, work)
const entry = { entity: "test", entityId: "1" }
const audits = (action: string) => db.auditLog.count({ where: { orgId: people.boss.orgId, action } })
const NO = "You do not have permission to do this"

async function company(slug: string, list: [string, Role, string?][]) {
  const org = await db.organization.create({ data: { name: "guard", slug } })
  for (const [k, role, boss] of list) {
    const user = await db.user.create({ data: { orgId: org.id, email: `${k}-${stamp}@example.test`, name: k, role } })
    const emp = await db.employee.create({ data: { orgId: org.id, userId: user.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", managerId: boss ? people[boss].employeeId : null } })
    people[k] = { userId: user.id, orgId: org.id, orgSlug: slug, role, employeeId: emp.id, signedInAt: Date.now() }
  }
}

describe.skipIf(!enabled)("Payroll guard", () => {
  beforeAll(async () => {
    await company(`vitest-guard-${stamp}`, [["boss", "SUPER_ADMIN"], ["admin", "HR_ADMIN"], ["hrm", "HR_MANAGER"], ["lead", "MANAGER"], ["member", "EMPLOYEE", "lead"], ["other", "EMPLOYEE"]])
    await company(`vitest-guard-b-${stamp}`, [["stranger", "SUPER_ADMIN"]])
  })
  beforeEach(() => { state.calls = true; as("boss") })
  afterAll(() => db.$disconnect())

  it("saves settings only for a Super Admin, with old and new values in the audit log", async () => {
    const { savePayrollSettings } = await actions(), slug = people.boss.orgSlug
    const input = { onePersonApproval: true, changeWarningPct: "7.5" }
    for (const k of ["admin", "hrm", "lead", "member"]) {
      as(k)
      expect(await savePayrollSettings(slug, input)).toEqual({ ok: false, message: NO })
    }
    as("stranger")
    expect((await savePayrollSettings(slug, input)).ok).toBe(false)
    state.actor = null
    expect((await savePayrollSettings(slug, input)).ok).toBe(false)
    expect(await audits("payroll.saveSettings")).toBe(0)

    as("boss")
    expect(await savePayrollSettings(slug, input)).toMatchObject({ ok: true, message: "Payroll settings saved" })
    const row = await db.auditLog.findFirstOrThrow({ where: { orgId: people.boss.orgId, action: "payroll.saveSettings" } })
    expect(row).toMatchObject({ userId: people.boss.userId, before: { onePersonApproval: false, changeWarningPct: "10.00" }, after: { onePersonApproval: true, changeWarningPct: "7.50" } })
    await savePayrollSettings(slug, { ...input, onePersonApproval: false })
  })

  it("names the wrong field, and saves declaration dates", async () => {
    const { savePayrollSettings, setDeclarationWindow } = await actions(), slug = people.boss.orgSlug
    expect(await savePayrollSettings(slug, { onePersonApproval: false, changeWarningPct: "101" })).toMatchObject({ ok: false, fieldErrors: { changeWarningPct: "Enter a percentage up to 100" } })
    as("admin")
    expect(await setDeclarationWindow(slug, { kind: "PROOF", opens: "2028-01-31", closes: "2028-01-01" })).toMatchObject({ ok: false, fieldErrors: { closes: "The last day cannot be before the first day" } })
    expect((await setDeclarationWindow(slug, { kind: "PROOF", opens: "2028-01-01", closes: "2028-01-31" })).ok).toBe(true)
    const s = await read("getSettings", (c) => c.tx.payrollSetting.findUniqueOrThrow({ where: { orgId: c.actor.orgId } }))
    expect(s).toMatchObject({ proofOpens: day("2028-01-01"), proofCloses: day("2028-01-31"), declarationOpens: null })
  })

  it("undoes a change that forgot the audit log or the check of the record", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    const add = (name: string) => (c: PayrollContext) => c.tx.payGroup.create({ data: { orgId: c.actor.orgId, name } })
    expect((await act("saveComponent", add("no log"))).ok).toBe(false)
    expect((await act("assignSalary", async (c) => { await add("no check")(c); await c.log(entry) })).ok).toBe(false)
    expect((await act("saveComponent", async (c) => { await add("good")(c); await c.log(entry) })).ok).toBe(true)
    const names = await read("listPeriods", (c) => c.tx.payGroup.findMany({ select: { name: true } }))
    expect(names).toEqual([{ name: "good" }])
    // The server log names the operation, never the data
    expect(quiet.mock.calls.flat().join(" ")).not.toContain("no log\"")
    quiet.mockRestore()
  })

  it("refuses the own salary, and a second decision by the same person", async () => {
    const decide = (madeById: string, employeeId: string) => act("decideSalary", async (c) => {
      const r = await c.allow({ employeeId, madeById })
      await c.log({ ...entry, after: { onePerson: r.onePerson } })
    })
    as("admin")
    expect((await decide(people.boss.userId, people.member.employeeId)).message).toBe("You do not have permission to do this")
    as("boss")
    expect((await decide(people.admin.userId, people.boss.employeeId)).message).toBe("You cannot do this for yourself. Ask another admin.")
    expect((await decide(people.boss.userId, people.member.employeeId)).message).toBe("Another person must do this, because you prepared it.")
    expect((await decide(people.admin.userId, people.member.employeeId)).ok).toBe(true)
    const { savePayrollSettings } = await actions()
    await savePayrollSettings(people.boss.orgSlug, { onePersonApproval: true, changeWarningPct: "10" })
    expect((await decide(people.boss.userId, people.member.employeeId)).ok).toBe(true)
    await savePayrollSettings(people.boss.orgSlug, { onePersonApproval: false, changeWarningPct: "10" })
    expect((await decide(people.boss.userId, people.member.employeeId)).ok).toBe(false)
  })

  it("lets a manager decide for the own team only, whatever manager the caller names", async () => {
    const decide = (k: string, managerId?: string) => act("decideClaim", async (c) => { await c.allow({ employeeId: people[k].employeeId, managerId }); await c.log(entry) })
    as("lead")
    expect((await decide("member")).ok).toBe(true)
    expect((await decide("other", people.lead.employeeId)).message).toBe("Not found")
    expect((await decide("stranger", people.lead.employeeId)).message).toBe("Not found")
    expect((await decide("lead")).message).toContain("yourself")
  })

  it("filters lists by the reach of the person", async () => {
    const seen = async (k: string) => { as(k); return (await read("listClaims", (c) => c.tx.employee.findMany({ where: c.people(), select: { firstName: true }, orderBy: { firstName: "asc" } }))).map((e) => e.firstName) }
    // Admins read the claims of others: this operation is not audited, by design
    expect(await seen("boss")).toEqual(["admin", "boss", "hrm", "lead", "member", "other"])
    expect(await seen("lead")).toEqual(["lead", "member"])
    expect(await seen("hrm")).toEqual(["hrm"])
    expect(await seen("member")).toEqual(["member"])
  })

  it("asks for the audit log when an admin opens somebody else's payslip, not for the own one", async () => {
    const { payrollRoute } = await guard()
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    const open = async (k: string, log: boolean) => (await payrollRoute(new Request(`http://x.test/?orgSlug=${people.boss.orgSlug}`), "downloadPayslip", async (c) => {
      await c.allow({ employeeId: people[k].employeeId })
      if (log) await c.log(entry)
      return new Response("pdf")
    })).status
    expect(await open("member", false)).toBe(500)
    expect(await open("member", true)).toBe(200)
    expect(await open("boss", false)).toBe(200)
    as("member")
    expect(await open("member", false)).toBe(200)
    expect(await open("other", true)).toBe(404)
    quiet.mockRestore()
  })

  it("keeps payments out of a sandbox and behind a recent sign-in", async () => {
    const release = () => act("releaseBatch", async (c) => { await c.allow({ madeById: people.admin.userId }); await c.log(entry) })
    const unlock = () => act("unlockRun", (c) => c.log(entry))
    const sandbox = { id: "s", name: "s", realUserId: people.boss.userId, homeOrgId: people.boss.orgId, homeSlug: "x" }
    expect((await release()).ok).toBe(true)
    as("boss", { signedInAt: Date.now() - 31 * 60000 })
    expect((await release()).message).toContain("sign in again")
    expect((await unlock()).message).toContain("sign in again")
    as("boss", { signedInAt: undefined })
    expect((await release()).ok).toBe(false)
    as("boss", { sandbox })
    expect((await release()).message).toBe("This is not possible in a sandbox")
    as("boss", { sandbox, signedInAt: undefined })
    expect((await unlock()).ok).toBe(true)
  })

  it("answers the progress of a run with the right HTTP status", async () => {
    const { withPayroll } = await import("@/server/payroll/db")
    const orgId = people.boss.orgId
    const run = await withPayroll(orgId, async (tx) => {
      const g = await tx.payGroup.create({ data: { orgId, name: "Monthly" } })
      const p = await tx.payrollPeriod.create({ data: { orgId, payGroupId: g.id, month: day("2027-04-01"), cutoffDate: day("2027-04-25"), payDate: day("2027-05-01") } })
      const r = await tx.payrollRun.create({ data: { orgId, periodId: p.id, preparedById: people.admin.userId } })
      await tx.payrollJob.createMany({ data: ["DONE", "DONE", "FAILED", "WAITING"].map((status) => ({ orgId, runId: r.id, kind: "CALCULATE", payload: {}, status: status as "DONE", createdById: people.admin.userId })) })
      return r
    })
    const { GET } = await import("@/app/api/payroll/runs/[runId]/progress/route")
    const get = (slug = people.boss.orgSlug, runId = run.id) => GET(new Request(`http://x.test/?orgSlug=${slug}`), { params: Promise.resolve({ runId }) })
    const ok = await get()
    expect(await ok.json()).toEqual({ status: "DRAFT", total: 4, done: 2, failed: 1 })
    expect(ok.headers.get("Cache-Control")).toBe("private, no-store")
    expect((await get(undefined, "none")).status).toBe(404)
    as("hrm"); expect((await get()).status).toBe(403)
    as("stranger"); expect((await get()).status).toBe(404)
    expect((await get(people.stranger.orgSlug)).status).toBe(404) // own company, run of another one
    state.actor = null; expect((await get()).status).toBe(401)
    as("boss"); state.calls = false; expect((await get()).status).toBe(429)
  })

  it("refuses an old revision", async () => {
    const { sameRevision } = await guard()
    const r = await act("submitRun", async (c) => { sameRevision(3, 2); await c.log(entry) })
    expect(r).toEqual({ ok: false, message: "This run was just changed. Reload the page." })
  })
})
