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

const stamp = Date.now()
const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role) {
  const u = await db!.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: `${k} Test`, role } })
  const e = await db!.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test" } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => {
  session.actor = people[k]
  return people[k]
}
const ask = async (who: string, request: { fields?: object; lists?: object }, profile: object = {}) => {
  const a = as(who)
  const { updateMyDetails } = await import("@/server/actions/employee-edit")
  return updateMyDetails(a.orgSlug, { phone: "", personalEmail: "", aboutMe: "", profile, request: { fields: {}, ...request } })
}
const actions = () => import("@/server/actions/profile-requests")
const waiting = () => db!.profileChangeRequest.findFirst({ where: { openFor: people.asha.employeeId } })
const target = async () => {
  const r = (await waiting())!
  return { id: r.id, version: r.updatedAt.toISOString() }
}
const approve = async (who: string, t?: { id: string; version: string }) => {
  const tt = t ?? (await target())
  return (await actions()).approveProfileRequest(as(who).orgSlug, tt)
}
const asha = () => db!.employee.findUniqueOrThrow({ where: { id: people.asha.employeeId }, include: { user: true, profile: true, education: true } })
const notices = (k: string) => db!.notification.findMany({ where: { userId: people[k].userId } })

describe.skipIf(!enabled)("profile change requests", () => {
  beforeAll(async () => {
    for (const o of ["one", "two"]) {
      const org = await db!.organization.create({ data: { name: o, slug: `vitest-requests-${o}-${stamp}` } })
      if (o === "one") {
        await add("hr", org.id, org.slug, "HR_ADMIN")
        await add("hr2", org.id, org.slug, "HR_MANAGER")
        await add("asha", org.id, org.slug, "EMPLOYEE")
        await add("boss", org.id, org.slug, "MANAGER")
      } else await add("otherhr", org.id, org.slug, "HR_ADMIN")
    }
  })
  beforeEach(async () => {
    const where = { orgId: people.hr.orgId }
    for (const t of [db!.auditLog, db!.notification, db!.profileChangeRequest, db!.employeeProfile, db!.employeeEducation] as unknown as { deleteMany(a: object): Promise<unknown> }[])
      await t.deleteMany({ where })
    await db!.employee.update({ where: { id: people.asha.employeeId }, data: { firstName: "asha", lastName: "Test", dateOfBirth: null } })
  })
  afterAll(async () => {
    const orgs = await db!.organization.findMany({ where: { slug: { startsWith: "vitest-requests-", endsWith: String(stamp) } } })
    const where = { orgId: { in: orgs.map((o) => o.id) } }
    await db!.auditLog.deleteMany({ where })
    await db!.notification.deleteMany({ where })
    await db!.employee.deleteMany({ where })
    await db!.user.deleteMany({ where })
    await db!.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db!.$disconnect()
  })

  it("saves allowed details at once and holds the rest for HR", async () => {
    expect((await ask("asha", { fields: { lastName: "Shah", passportNumber: "Z1234567", designation: "CEO" } }, { currentAddress: "12 Park Road" })).message).toBe("Sent to HR")
    const e = await asha()
    expect([e.lastName, e.profile?.currentAddress, e.profile?.passportNumber]).toEqual(["Test", "12 Park Road", null])
    expect((await waiting())?.fields.sort()).toEqual(["lastName", "passportNumber"])
    for (const k of ["hr", "hr2"]) expect((await notices(k)).length).toBe(1)
    expect(await notices("boss")).toEqual([])
    const traces = JSON.stringify([await notices("hr"), await db!.auditLog.findMany({ where: { orgId: people.hr.orgId } })])
    expect(traces).not.toMatch(/Z1234567|Shah|Park Road/)
  })

  it("approving applies everything, tells the employee and empties the copy", async () => {
    await ask("asha", { fields: { lastName: "Shah", dateOfBirth: "1996-12-15", passportNumber: "Z1" }, lists: { education: { rows: [{ school: "A" }], removed: [] } } })
    expect((await approve("hr")).ok).toBe(true)
    const e = await asha()
    expect([e.lastName, e.user.name, e.profile?.passportNumber, e.education[0].school]).toEqual(["Shah", "asha Shah", "Z1", "A"])
    expect(e.dateOfBirth).toEqual(new Date("1996-12-15"))
    const r = await db!.profileChangeRequest.findFirstOrThrow({ where: { employeeId: e.id } })
    expect(r).toMatchObject({ status: "APPROVED", openFor: null, changes: {}, reviewedById: people.hr.userId })
    expect((await notices("asha"))[0].title).toBe("Profile changes approved")
  })

  it("rejecting changes nothing and gives the reason", async () => {
    await ask("asha", { fields: { lastName: "Shah" } })
    const t = await target()
    const { rejectProfileRequest } = await actions()
    expect((await rejectProfileRequest(as("hr").orgSlug, t, " ")).ok).toBe(false)
    expect((await rejectProfileRequest(people.hr.orgSlug, t, "Send the certificate")).ok).toBe(true)
    expect((await asha()).lastName).toBe("Test")
    expect((await notices("asha"))[0].body).toContain("Send the certificate")
    expect((await approve("hr", t)).message).toBe("This request was already handled")
    await ask("asha", { fields: { lastName: "Shah" } }) // can ask again
    expect(await waiting()).not.toBeNull()
  })

  it("only HR of the same company decides, and never on their own request", async () => {
    await ask("asha", { fields: { lastName: "Shah" } })
    const t = await target()
    for (const who of ["asha", "boss", "otherhr"]) expect((await approve(who, t)).ok).toBe(false)
    people.ashaAsHr = { ...people.asha, role: "HR_ADMIN" }
    expect((await approve("ashaAsHr", t)).message).toBe("You cannot decide on your own request")
    expect((await asha()).lastName).toBe("Test")
  })

  it("HR cannot approve a version they have not seen", async () => {
    await ask("asha", { fields: { lastName: "Shah" } })
    const seen = await target()
    await ask("asha", { fields: { passportNumber: "Z9" } })
    expect((await waiting())?.fields.sort()).toEqual(["lastName", "passportNumber"]) // still one request, with both
    expect((await notices("hr")).length).toBe(1) // told once
    expect((await approve("hr", seen)).message).toMatch(/has changed this request/)
    expect((await approve("hr")).ok).toBe(true)
  })

  it("two reviewers at once: one wins", async () => {
    await ask("asha", { lists: { education: { rows: [{ school: "A" }], removed: [] } } })
    const t = await target()
    const r = await Promise.all([approve("hr", t), approve("hr2", t)])
    expect(r.filter((x) => x.ok).length).toBe(1)
    expect((await asha()).education.length).toBe(1)
  })

  it("the employee can withdraw, or put everything back", async () => {
    await ask("asha", { fields: { lastName: "Shah" } })
    const { withdrawMyProfileRequest } = await actions()
    expect((await withdrawMyProfileRequest(as("asha").orgSlug)).ok).toBe(true)
    expect(await waiting()).toBeNull()
    await ask("asha", { fields: { lastName: "Shah" } })
    await ask("asha", { fields: { lastName: "Test" } })
    expect(await waiting()).toBeNull()
  })

  it("a request that no longer fits is refused as a whole", async () => {
    await db!.employeeEducation.create({ data: { orgId: people.hr.orgId, employeeId: people.asha.employeeId, school: "A" } })
    const row = (await asha()).education[0]
    await ask("asha", { fields: { lastName: "Shah" }, lists: { education: { rows: [{ id: row.id, school: "B" }], removed: [] } } })
    await db!.employeeEducation.delete({ where: { id: row.id } })
    expect((await approve("hr")).message).toMatch(/somebody removed/)
    expect((await asha()).lastName).toBe("Test")
    expect(await waiting()).not.toBeNull()
  })

  it("the list is for HR only and shows old and new", async () => {
    await ask("asha", { fields: { lastName: "Shah" } })
    const { profileRequestRows } = await import("@/server/profile-requests")
    expect((await profileRequestRows(people.hr))[0].lines).toEqual([{ label: "Last name", from: "Test", to: "Shah" }])
    for (const k of ["boss", "asha", "otherhr"]) expect(await profileRequestRows(people[k])).toEqual([])
  })
})
