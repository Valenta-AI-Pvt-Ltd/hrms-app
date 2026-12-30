// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

const session = vi.hoisted(() => ({ actor: null as unknown as { role: string } }))
vi.mock("@/lib/access", () => ({
  requireActor: async (_: string, roles?: string[]) => { if (roles && !roles.includes(session.actor.role)) throw Object.assign(new Error("Not allowed"), { name: "AuthError" }); return session.actor },
  isAuthError: (e: unknown) => e instanceof Error && e.name === "AuthError", isServiceError: () => false,
}))
vi.mock("@/lib/preferences", async () => {
  const { makeDisplay } = await import("@/lib/display")
  return { getDisplay: async () => makeDisplay({ timeZone: "Asia/Kolkata", dateFormat: "d MMM yyyy" } as never) }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), cache: <T,>(f: T) => f }))

const stamp = Date.now()
type Org = { id: string; slug: string }
let org: Org, sandbox: Org
const who: Record<string, Actor> = {}
let key = ""

async function person(k: string, role: Role, o = org) {
  const u = await db.user.create({ data: { orgId: o.id, email: `${k}-ak-${stamp}@example.test`, name: k, role } })
  const e = await db.employee.create({ data: { orgId: o.id, userId: u.id, employeeCode: `${k}-ak-${stamp}`, firstName: k, lastName: "Test", joinDate: new Date("2025-01-06T00:00:00Z") } })
  who[k] = { userId: u.id, orgId: o.id, orgSlug: o.slug, role, employeeId: e.id }
}
const as = (k: string) => { session.actor = who[k] }
const row = (n: string, more: Record<string, unknown> = {}) => ({ firstName: n, lastName: "Bulk", email: `${n.toLowerCase()}-${stamp}@example.test`, designation: "Analyst", department: `Bulk ${stamp}`, location: "Pune", joinDate: "2027-01-05", ...more })
const call = async (body: unknown, opts: { key?: string | null; type?: string } = {}) => {
  const { POST } = await import("@/app/api/v1/employees/bulk/route")
  const headers: Record<string, string> = { "content-type": opts.type ?? "application/json" }
  const k = opts.key === undefined ? key : opts.key
  if (k) headers.authorization = `Bearer ${k}`
  const res = await POST(new Request("http://localhost/api/v1/employees/bulk", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }))
  return { status: res.status, json: await res.json() }
}
const count = (emails: string[]) => db.user.count({ where: { orgId: org.id, email: { in: emails } } })

describe.skipIf(!enabled)("API keys and the bulk employees API", () => {
  beforeAll(async () => {
    org = await db.organization.create({ data: { name: "keys", slug: `vitest-ak-${stamp}`, maxSeats: 100 } })
    sandbox = await db.organization.create({ data: { name: "copy", slug: `vitest-ak2-${stamp}`, sandboxOfId: org.id } })
    await person("Owner", "SUPER_ADMIN")
    await person("Hr", "HR_ADMIN")
    await person("Hrm", "HR_MANAGER")
    await person("Boss", "MANAGER")
    await person("Copy", "SUPER_ADMIN", sandbox)
  })
  afterAll(async () => {
    if (!enabled) return
    for (const o of [org, sandbox]) {
      await db.auditLog.deleteMany({ where: { orgId: o.id } })
      await db.apiKey.deleteMany({ where: { orgId: o.id } })
      await db.employee.updateMany({ where: { orgId: o.id }, data: { managerId: null } })
      await db.employee.deleteMany({ where: { orgId: o.id } })
      await db.user.deleteMany({ where: { orgId: o.id } })
      await db.department.deleteMany({ where: { orgId: o.id } })
      await db.location.deleteMany({ where: { orgId: o.id } })
    }
    await db.organization.deleteMany({ where: { id: { in: [sandbox.id, org.id] } } })
    await db.$disconnect()
  })

  describe("keys", () => {
    it("only a Super Admin of the real company can make one", async () => {
      const { createApiKey } = await import("@/server/actions/api-keys")
      for (const k of ["Hr", "Hrm", "Boss"]) { as(k); expect(await createApiKey(org.slug, "x")).toMatchObject({ ok: false }) }
      session.actor = { ...who.Owner, sandbox: { id: "s", name: "s", realUserId: who.Owner.userId, homeOrgId: org.id, homeSlug: org.slug } } as Actor
      expect(await createApiKey(org.slug, "x")).toMatchObject({ ok: false, message: expect.stringContaining("sandbox") })
      as("Owner")
      expect(await createApiKey(org.slug, "  ")).toMatchObject({ ok: false })
      const r = await createApiKey(org.slug, "Payroll system")
      expect(r).toMatchObject({ ok: true })
      key = (r as { key: string }).key
      expect(key).toMatch(/^hrms_[a-z0-9]{12}_[A-Za-z0-9_-]{43}$/)
    })
    it("keeps only a hash, never the key, and writes the audit log", async () => {
      const stored = await db.apiKey.findFirstOrThrow({ where: { orgId: org.id } })
      expect(JSON.stringify(stored)).not.toContain(key.split("_")[2])
      expect(stored.hash).toMatch(/^[0-9a-f]{64}$/)
      expect(await db.auditLog.count({ where: { orgId: org.id, action: "api_key.created", entityId: stored.id } })).toBe(1)
    })
  })

  describe("POST /api/v1/employees/bulk", () => {
    it("refuses a missing, malformed or wrong key", async () => {
      expect((await call({ employees: [row("A")] }, { key: null })).status).toBe(401)
      expect((await call({ employees: [row("A")] }, { key: "not-a-key" })).status).toBe(401)
      expect((await call({ employees: [row("A")] }, { key: key.slice(0, -1) + (key.endsWith("A") ? "B" : "A") })).status).toBe(401)
    })
    it("checks the body", async () => {
      expect((await call("{oops")).json.error.code).toBe("invalid_json")
      expect((await call({ employees: [] })).status).toBe(400)
      expect((await call({ employees: Array.from({ length: 501 }, (_, i) => row(`R${i}`)) })).json.error.message).toContain("500")
      expect((await call({ employees: [row("A")] }, { type: "text/plain" })).status).toBe(415)
    })
    it("a dry run checks the rows and saves nothing", async () => {
      const r = await call({ dryRun: true, employees: [row("Dana"), row("Eli"), row("Bad", { email: "nope" })] })
      expect(r).toMatchObject({ status: 200, json: { ok: true, dryRun: true, valid: 2, skipped: 1, errors: [{ index: 2, message: "Email is not valid" }] } })
      expect(await count([row("Dana").email, row("Eli").email])).toBe(0)
    })
    it("saves the good rows, skips the others by index, and links a manager in the same call", async () => {
      const r = await call({ employees: [row("Dana"), row("Eli", { managerEmail: row("Dana").email }), row("Dup", { email: `HR-ak-${stamp}@example.test` }), row("Nodate", { joinDate: "" })] })
      expect(r.status).toBe(200)
      expect(r.json).toMatchObject({ ok: true, dryRun: false, created: 2, skipped: 2 })
      expect(r.json.errors).toEqual([{ index: 2, message: "Email already exists in this workspace" }, { index: 3, message: "Join date is required" }])
      const eli = await db.employee.findFirstOrThrow({ where: { orgId: org.id, user: { email: row("Eli").email } }, select: { managerId: true, user: { select: { role: true } } } })
      const dana = await db.employee.findFirstOrThrow({ where: { orgId: org.id, user: { email: row("Dana").email } }, select: { id: true } })
      expect(eli.managerId).toBe(dana.id)
      expect(eli.user.role).toBe("EMPLOYEE") // never more than an employee
      expect(await db.auditLog.count({ where: { orgId: org.id, action: "employees.imported_by_api" } })).toBe(1)
    })
    it("sending the same rows again adds nobody twice", async () => {
      const r = await call({ employees: [row("Dana"), row("Eli")] })
      expect(r.json).toMatchObject({ created: 0, skipped: 2 })
      expect(await count([row("Dana").email])).toBe(1)
    })
    it("stops working when the maker is no longer a Super Admin", async () => {
      await db.user.update({ where: { id: who.Owner.userId }, data: { role: "HR_ADMIN" } })
      expect((await call({ dryRun: true, employees: [row("Fay")] })).status).toBe(401)
      await db.user.update({ where: { id: who.Owner.userId }, data: { role: "SUPER_ADMIN" } })
      expect((await call({ dryRun: true, employees: [row("Fay")] })).status).toBe(200)
    })
    it("a key of a sandbox copy is refused", async () => {
      const { newKey } = await import("@/lib/api-keys")
      const k = newKey()
      await db.apiKey.create({ data: { orgId: sandbox.id, name: "copy", prefix: k.prefix, hash: k.hash, scopes: ["employees:write"], createdById: who.Copy.userId } })
      expect((await call({ dryRun: true, employees: [row("Gil")] }, { key: k.key })).status).toBe(401)
    })
    it("a revoked key is refused at once", async () => {
      const { revokeApiKey } = await import("@/server/actions/api-keys")
      const id = (await db.apiKey.findFirstOrThrow({ where: { orgId: org.id } })).id
      as("Hr")
      expect(await revokeApiKey(org.slug, id)).toMatchObject({ ok: false })
      as("Owner")
      expect(await revokeApiKey(org.slug, id)).toMatchObject({ ok: true })
      expect(await revokeApiKey(org.slug, id)).toMatchObject({ ok: false })
      expect((await call({ dryRun: true, employees: [row("Hal")] })).status).toBe(401)
    })
  })

  describe("forecast schedule", () => {
    it("weekly runs after a week, monthly after a month, manual never", async () => {
      const { isDue } = await import("@/server/forecasting/make")
      const now = Date.parse("2027-02-01T03:00:00Z"), day = 86_400_000
      expect(isDue("weekly", undefined, now)).toBe(true)
      expect(isDue("weekly", now - 6 * day, now)).toBe(false)
      expect(isDue("weekly", now - 7 * day, now)).toBe(true)
      expect(isDue("monthly", now - 7 * day, now)).toBe(false)
      expect(isDue("monthly", now - 28 * day, now)).toBe(true)
      expect(isDue("manual", undefined, now)).toBe(false)
      expect(isDue("manual", now - 365 * day, now)).toBe(false)
    })
    it("each part keeps its own schedule, and a run of everything counts for both", async () => {
      const { dueParts } = await import("@/server/forecasting/make")
      const now = Date.parse("2027-02-01T03:00:00Z"), day = 86_400_000
      expect(dueParts({ people: "weekly", time: "weekly" }, [], now)).toEqual(["people", "time"])
      expect(dueParts({ people: "monthly", time: "weekly" }, [{ at: now - 8 * day, parts: [] }], now)).toEqual(["time"])
      expect(dueParts({ people: "monthly", time: "weekly" }, [{ at: now - 2 * day, parts: ["time"] }, { at: now - 29 * day, parts: [] }], now)).toEqual(["people"])
      expect(dueParts({ people: "manual", time: "weekly" }, [{ at: now - 2 * day, parts: ["time"] }], now)).toEqual([])
    })
  })

  describe("analytics settings for Super Admins only", () => {
    it("an HR Admin cannot change payroll access or the forecast schedule, even through the general save", async () => {
      const { updateOrgSettings } = await import("@/lib/settings")
      expect(await updateOrgSettings(who.Hr, { payrollAccess: [who.Hr.userId] } as never)).toEqual({ ok: false, message: "Not allowed" })
      expect(await updateOrgSettings(who.Hr, { forecastTimeSchedule: "manual" } as never)).toEqual({ ok: false, message: "Not allowed" })
      const { savePayrollAccess, saveForecastSchedule } = await import("@/server/actions/analytics")
      as("Hr")
      expect(await savePayrollAccess(org.slug, [who.Hr.userId])).toMatchObject({ ok: false })
      expect(await saveForecastSchedule(org.slug, { people: "manual", time: "manual" })).toMatchObject({ ok: false })
    })
    it("a Super Admin gives payroll access to HR people only", async () => {
      const { savePayrollAccess, saveForecastSchedule } = await import("@/server/actions/analytics")
      as("Owner")
      expect(await savePayrollAccess(org.slug, [who.Boss.userId])).toMatchObject({ ok: false })
      expect(await savePayrollAccess(org.slug, ["made-up-id"])).toMatchObject({ ok: false })
      expect(await savePayrollAccess(org.slug, [who.Hrm.userId])).toMatchObject({ ok: true })
      expect(await saveForecastSchedule(org.slug, { people: "monthly", time: "weekly" })).toMatchObject({ ok: true })
      expect(await saveForecastSchedule(org.slug, { people: "daily", time: "weekly" } as never)).toMatchObject({ ok: false })
      const { getOrgSettings } = await import("@/lib/settings")
      expect(await getOrgSettings(org.id)).toMatchObject({ payrollAccess: [who.Hrm.userId], forecastPeopleSchedule: "monthly", forecastTimeSchedule: "weekly" })
    })
    it("only the HR Manager who was given access can open Payroll analytics", async () => {
      const { loadScope } = await import("@/server/analytics/scope")
      expect((await loadScope(who.Hrm, {})).payroll).toBe(true)
      expect((await loadScope(who.Hr, {})).payroll).toBe(false)
      expect((await loadScope(who.Owner, {})).payroll).toBe(true)
      expect((await loadScope(who.Boss, {})).payroll).toBe(false)
      const { loadView } = await import("@/server/analytics/views")
      await expect(loadView(await loadScope(who.Hr, {}), "payroll")).rejects.toThrow()
      // Moved to manager: the access stops with the role
      await db.user.update({ where: { id: who.Hrm.userId }, data: { role: "MANAGER" } })
      expect((await loadScope({ ...who.Hrm, role: "MANAGER" }, {})).payroll).toBe(false)
    })
  })
})
