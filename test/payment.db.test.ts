// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : null

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => {
  const err = (m: string) => Object.assign(new Error(m), { name: "AuthError" })
  return {
    isAuthError: (e: unknown) => e instanceof Error && e.name === "AuthError",
    requireActor: async (slug: string, roles?: string[]) => {
      const a = session.actor as Actor
      if (slug !== a.orgSlug) throw err("Not found")
      if (roles && !roles.includes(a.role)) throw err("Not allowed")
      return a
    },
  }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const ACCOUNT = "50100012345678"
const PAN = "ABCDE1234F"
const stamp = Date.now()
const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role) {
  const u = await db!.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
  const e = await db!.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test" } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => {
  session.actor = people[k]
  return people[k]
}
const hrSave = async (who: string, about: string, payment: object) => {
  const a = as(who)
  const { updateEmployee } = await import("@/server/actions/employee-edit")
  const blank = Object.fromEntries(
    ["designation", "grade", "gender", "departmentId", "locationId", "managerId", "joinDate", "dateOfBirth", "phone", "personalEmail", "maritalStatus", "employeeRole", "companyName", "workMode", "workLocation", "shiftTimings", "serviceLine", "serviceRegion", "aboutMe"].map((k) => [k, ""])
  )
  return updateEmployee(a.orgSlug, people[about].employeeId, { ...blank, firstName: about, lastName: "Test", employeeCode: `${about}-${stamp}`, employmentType: "FULL_TIME", payment })
}
const ask = async (payment: object) => {
  const a = as("asha")
  const { updateMyDetails } = await import("@/server/actions/employee-edit")
  return updateMyDetails(a.orgSlug, { phone: "", personalEmail: "", aboutMe: "", request: { fields: {}, payment } })
}
const show = async (who: string, about: string) => (await import("@/server/actions/payment")).showPayment(as(who).orgSlug, people[about].employeeId)
const logs = () => db!.auditLog.findMany({ where: { orgId: people.hr.orgId }, orderBy: { createdAt: "asc" } })
// Everything the database holds about this company that could contain a number
const everything = async () => {
  const where = { orgId: people.hr.orgId }
  return JSON.stringify([await logs(), await db!.notification.findMany({ where }), await db!.profileChangeRequest.findMany({ where }), await db!.employeePayment.findMany({ where }), await db!.employeeProfile.findMany({ where })])
}

describe.skipIf(!enabled)("bank and ID details", () => {
  beforeAll(async () => {
    for (const o of ["one", "two"]) {
      const org = await db!.organization.create({ data: { name: o, slug: `vitest-payment-${o}-${stamp}` } })
      if (o === "one") {
        await add("hr", org.id, org.slug, "HR_ADMIN")
        await add("asha", org.id, org.slug, "EMPLOYEE")
        await add("ravi", org.id, org.slug, "EMPLOYEE")
        await add("boss", org.id, org.slug, "MANAGER")
      } else await add("otherhr", org.id, org.slug, "HR_ADMIN")
    }
  })
  beforeEach(async () => {
    vi.stubEnv("PROFILE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"))
    const where = { orgId: people.hr.orgId }
    await db!.auditLog.deleteMany({ where })
    await db!.notification.deleteMany({ where })
    await db!.profileChangeRequest.deleteMany({ where })
    await db!.employeePayment.deleteMany({ where })
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    const orgs = await db!.organization.findMany({ where: { slug: { startsWith: "vitest-payment-", endsWith: String(stamp) } } })
    const where = { orgId: { in: orgs.map((o) => o.id) } }
    await db!.auditLog.deleteMany({ where })
    await db!.notification.deleteMany({ where })
    await db!.employee.deleteMany({ where })
    await db!.user.deleteMany({ where })
    await db!.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db!.$disconnect()
  })

  it("HR saves; the database and the logs never hold a readable number", async () => {
    expect((await hrSave("hr", "asha", { accountNumber: "5010 0012 345678", pan: PAN, bankName: "HDFC" })).ok).toBe(true)
    expect(await everything()).not.toMatch(/50100012345678|ABCDE1234F|HDFC/)
    expect((await logs()).map((l) => l.action)).toEqual(["payment.updated"])
    expect(await db!.notification.count({ where: { userId: people.asha.userId, title: "Your bank details were changed" } })).toBe(1)
    expect((await hrSave("hr", "asha", { pan: PAN })).message).toBe("Nothing was changed")
    const { maskedPayment } = await import("@/server/payment-details")
    expect((await maskedPayment(db!, people.hr.orgId, people.asha.employeeId)).values).toEqual({ accountNumber: "••••5678", pan: "••••234F", bankName: "HDFC" })
  })

  it("only HR and the person see full numbers, and every view is recorded", async () => {
    await hrSave("hr", "asha", { accountNumber: ACCOUNT })
    await db!.auditLog.deleteMany({ where: { orgId: people.hr.orgId } })
    for (const who of ["hr", "asha"]) expect(await show(who, "asha")).toEqual({ ok: true, values: { accountNumber: ACCOUNT } })
    expect((await logs()).map((l) => [l.action, l.userId])).toEqual([["payment.viewed", people.hr.userId], ["payment.viewed", people.asha.userId]])
    for (const who of ["ravi", "boss"]) expect((await show(who, "asha")).ok).toBe(false)
    expect(await show("otherhr", "asha")).toEqual({ ok: true, values: {} }) // another company finds nothing
    expect((await hrSave("boss", "asha", { pan: PAN })).ok).toBe(false)
    expect((await logs()).length).toBe(2)
  })

  it("an employee's change waits for HR, encrypted, and is applied on approval", async () => {
    await hrSave("hr", "asha", { accountNumber: ACCOUNT, bankName: "HDFC" })
    expect((await ask({ accountNumber: "999988887777" })).message).toBe("Sent to HR")
    expect((await show("asha", "asha"))).toEqual({ ok: true, values: { accountNumber: ACCOUNT } })
    expect(await everything()).not.toMatch(/999988887777/)

    const { profileRequestRows } = await import("@/server/profile-requests")
    const [row] = await profileRequestRows(people.hr)
    expect(row.paymentLines).toEqual([{ label: "Bank account number", from: "••••5678", to: "••••7777" }])
    const { showRequestPayment } = await import("@/server/actions/payment")
    expect((await showRequestPayment(as("boss").orgSlug, row.id)).ok).toBe(false)
    expect(await showRequestPayment(as("hr").orgSlug, row.id)).toEqual({ ok: true, lines: [{ label: "Bank account number", from: ACCOUNT, to: "999988887777" }] })
    expect((await logs()).at(-1)?.action).toBe("payment.viewed")

    const { approveProfileRequest } = await import("@/server/actions/profile-requests")
    expect((await approveProfileRequest(people.hr.orgSlug, row)).ok).toBe(true)
    expect(await show("hr", "asha")).toEqual({ ok: true, values: { accountNumber: "999988887777" } })
    expect((await db!.profileChangeRequest.findFirstOrThrow({ where: { id: row.id } })).payment).toBeNull()
  })

  it("HR cannot change their own record; their request waits for another HR person", async () => {
    const own = { where: { id: people.hr.employeeId } }
    const was = await db!.employee.findUniqueOrThrow(own)
    const direct = await hrSave("hr", "hr", { accountNumber: ACCOUNT })
    expect([direct.ok, direct.message]).toEqual([false, expect.stringContaining("your own record")])
    expect(await db!.employeePayment.count({ where: { employeeId: people.hr.employeeId } })).toBe(0)
    expect(await db!.employee.findUniqueOrThrow(own)).toEqual(was)
    expect(await logs()).toEqual([])

    const { updateMyDetails } = await import("@/server/actions/employee-edit")
    expect((await updateMyDetails(as("hr").orgSlug, { phone: "", personalEmail: "", aboutMe: "", request: { fields: {}, payment: { accountNumber: ACCOUNT } } })).message).toBe("Sent to HR")
    expect(await show("hr", "hr")).toEqual({ ok: true, values: {} })
    const { profileRequestRows } = await import("@/server/profile-requests")
    const [row] = await profileRequestRows(people.hr)
    const { approveProfileRequest } = await import("@/server/actions/profile-requests")
    expect((await approveProfileRequest(as("hr").orgSlug, row)).message).toBe("You cannot decide on your own request")
    people.hr2 = { ...people.boss, role: "HR_ADMIN" }
    expect((await approveProfileRequest(as("hr2").orgSlug, row)).ok).toBe(true)
    expect(await show("hr", "hr")).toEqual({ ok: true, values: { accountNumber: ACCOUNT } })
  })

  it("refuses wrong numbers, and saves nothing", async () => {
    expect((await ask({ aadhaar: "123", bankName: "X" })).message).toBe("Aadhaar number must be 12 digits")
    expect(await db!.profileChangeRequest.count({ where: { orgId: people.hr.orgId } })).toBe(0)
  })

  it("two HR people saving different details at once both keep theirs", async () => {
    await hrSave("hr", "asha", { bankName: "HDFC" })
    const { savePayment, readPayment } = await import("@/server/payment-details")
    const one = (sent: Record<string, string>) => db!.$transaction((tx) => savePayment(tx, people.hr.orgId, people.asha.employeeId, sent))
    await Promise.all([one({ pan: PAN }), one({ accountNumber: ACCOUNT })])
    expect(await readPayment(db!, people.hr.orgId, people.asha.employeeId)).toEqual({ bankName: "HDFC", pan: PAN, accountNumber: ACCOUNT })
  })

  it("without the key or with a wrong one: a clear message, and nothing is overwritten", async () => {
    await hrSave("hr", "asha", { pan: PAN })
    const before = await db!.employeePayment.findFirst({ where: { employeeId: people.asha.employeeId } })
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    for (const key of ["", Buffer.alloc(32, 8).toString("base64")]) {
      vi.stubEnv("PROFILE_ENCRYPTION_KEY", key)
      const { maskedPayment } = await import("@/server/payment-details")
      expect((await maskedPayment(db!, people.hr.orgId, people.asha.employeeId)).problem).toMatch(/administrator/)
      expect((await hrSave("hr", "asha", { bankName: "New" })).message).toMatch(/administrator/)
      expect((await show("hr", "asha")).ok).toBe(false)
      expect((await hrSave("hr", "asha", {})).ok).toBe(true) // the rest of the form still works
    }
    quiet.mockRestore()
    expect(await db!.employeePayment.findFirst({ where: { employeeId: people.asha.employeeId } })).toEqual(before)
  })
})
