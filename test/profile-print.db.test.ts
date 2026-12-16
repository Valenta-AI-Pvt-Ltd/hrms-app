// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : null

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => {
  class AuthError extends Error {
    name = "AuthError"
  }
  return {
    AuthError,
    requireActor: async (slug?: string) => {
      const a = session.actor as Actor | null
      if (!a || (slug && slug !== a.orgSlug)) throw new AuthError("Not allowed")
      return a
    },
  }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))

const stamp = Date.now()
const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role, extra = {}) {
  const u = await db!.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
  const e = await db!.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", ...extra } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
async function print(who: string, about = "asha") {
  session.actor = people[who]
  const { loadPrintProfile, recordPrint } = await import("@/server/profile-print")
  const p = await loadPrintProfile(people[who].orgSlug, people[about].employeeId)
  await recordPrint(p)
  return p
}

describe.skipIf(!enabled)("printed profile", () => {
  beforeAll(async () => {
    vi.stubEnv("PROFILE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"))
    for (const o of ["one", "two"]) {
      const org = await db!.organization.create({ data: { name: o, slug: `vitest-print-${o}-${stamp}` } })
      if (o === "one") {
        await add("boss", org.id, org.slug, "MANAGER")
        await add("asha", org.id, org.slug, "EMPLOYEE", { managerId: people.boss.employeeId, dateOfBirth: new Date("1995-06-05") })
        await add("hr", org.id, org.slug, "HR_MANAGER")
        await add("ravi", org.id, org.slug, "EMPLOYEE")
      } else await add("otherhr", org.id, org.slug, "HR_ADMIN")
    }
    const { savePayment } = await import("@/server/payment-details")
    const { orgId, employeeId } = people.asha
    await db!.$transaction((tx) => savePayment(tx, orgId, employeeId, { accountNumber: "50100012345678", pan: "ABCDE1234F" }))
    await db!.employeeDependent.create({ data: { orgId, employeeId, name: "Meera", relationship: "Mother" } })
    await db!.employeeForm.create({ data: { orgId, employeeId, form: "travelRequest", number: 3, status: "PENDING", values: { to: "Pune", from: "Delhi", startDate: "2026-12-20" } } })
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    const orgs = await db!.organization.findMany({ where: { slug: { startsWith: "vitest-print-", endsWith: String(stamp) } } })
    const where = { orgId: { in: orgs.map((o) => o.id) } }
    await db!.auditLog.deleteMany({ where })
    await db!.employee.updateMany({ where, data: { managerId: null } })
    await db!.employee.deleteMany({ where })
    await db!.user.deleteMany({ where })
    await db!.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db!.$disconnect()
  })

  it("only HR and the person can print", async () => {
    for (const who of ["boss", "ravi", "otherhr"]) await expect(print(who), who).rejects.toThrow()
    expect(await db!.auditLog.count({ where: { orgId: people.hr.orgId } })).toBe(0)
    expect((await print("asha")).printedBy).toBe("asha")
    expect((await print("hr")).name).toBe("asha Test")
    const log = await db!.auditLog.findMany({ where: { orgId: people.hr.orgId } })
    expect(log.map((l) => [l.action, l.entityId])).toEqual(Array(2).fill(["profile.printed", people.asha.employeeId]))
  })

  it("prints what is filled in, and only the last 4 digits", async () => {
    const { sections } = await print("hr")
    expect(sections.map((s) => s.key)).toEqual(["basic", "work", "personal", "dependents", "payment", "travelRequest"])
    const text = JSON.stringify(sections)
    expect(text).not.toMatch(/50100012345678|ABCDE1234F/)
    expect(text).toMatch(/••••5678/)
    expect(sections.find((s) => s.key === "travelRequest")?.entries).toEqual([
      {
        title: "TR-3 · Pune",
        lines: [
          { label: "From (place)", value: "Delhi", wide: false },
          { label: "Departure date", value: "20 Dec 2026", wide: false },
          { label: "Approval", value: "Waiting for HR", wide: false },
        ],
      },
    ])
  })
})
