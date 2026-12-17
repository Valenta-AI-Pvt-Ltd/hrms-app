// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import type { Search } from "@/lib/it-assets"
import { KEYS, readOnboardingFilters } from "@/lib/onboarding"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => {
  class AuthError extends Error {
    name = "AuthError"
  }
  return {
    AuthError,
    isAuthError: (e: unknown) => e instanceof AuthError,
    isServiceError: () => false,
    requireActor: async (slug?: string, roles?: string[]) => {
      const a = session.actor as Actor | null
      if (!a || (slug && slug !== a.orgSlug) || (roles && !roles.includes(a.role))) throw new AuthError("Not allowed")
      return a
    },
  }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role, boss?: string) {
  const u = await db.user.create({ data: { orgId, email: `${k}-onboarding-${stamp}@example.test`, name: k, role } })
  const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", managerId: boss ? people[boss].employeeId : null } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => (session.actor = people[k]) as Actor
const actions = () => import("@/server/actions/onboarding")
const start = async (who: string, joiner: string) => (await actions()).addNewJoiner(as(who).orgSlug, people[joiner].employeeId)
const tick = async (who: string, id: string, item: string, done = true) => (await actions()).setOnboardingItem(as(who).orgSlug, id, item, done)
const remove = async (who: string, id: string) => (await actions()).removeOnboarding(as(who).orgSlug, id)
const list = async (who: string, sp: Search = {}) => {
  const a = as(who)
  return (await import("@/server/onboarding")).onboardingPage(a, readOnboardingFilters(sp, a.role === "HR_ADMIN"))
}
const names = async (who: string, sp: Search = {}) => (await list(who, sp)).rows.map((r) => r.person.name.split(" ")[0]).sort()
const saved = (k: string) => db.onboardingChecklist.findUnique({ where: { employeeId: people[k].employeeId } })
const notices = async (who: string) => (await db.notification.findMany({ where: { userId: people[who].userId } })).map((n) => n.title)

describe.skipIf(!enabled)("Onboarding checklist", () => {
  let id = ""
  beforeAll(async () => {
    const org = (n: string) => db.organization.create({ data: { name: n, slug: `${n}-${stamp}` } })
    const [a, b] = [await org("onboarding-a"), await org("onboarding-b")]
    await add("hr", a.id, a.slug, "HR_ADMIN")
    await add("boss", a.id, a.slug, "MANAGER")
    await add("lead", a.id, a.slug, "EMPLOYEE", "boss")
    await add("asha", a.id, a.slug, "EMPLOYEE", "lead")
    await add("ravi", a.id, a.slug, "EMPLOYEE")
    await add("stranger", b.id, b.slug, "HR_ADMIN")
  }, 60000)
  beforeEach(async () => {
    const orgId = { in: [people.hr.orgId, people.stranger.orgId] }
    await db.notification.deleteMany({ where: { orgId } })
    await db.onboardingChecklist.deleteMany({ where: { orgId } })
    expect(await start("hr", "asha")).toMatchObject({ ok: true })
    id = (await saved("asha"))!.id
  })
  afterAll(async () => {
    for (const orgId of new Set(Object.values(people).map((p) => p.orgId))) await db.organization.delete({ where: { id: orgId } }).catch(() => {})
    await db.$disconnect()
  })

  it("is started by HR, once for each person", async () => {
    expect(await notices("asha")).toEqual(["Your onboarding checklist is ready"])
    expect(await notices("lead")).toEqual(["asha Test is joining your team"])
    expect(await start("hr", "asha")).toMatchObject({ ok: false, message: "asha Test already has an onboarding checklist" })
    for (const who of ["boss", "ravi"]) expect((await start(who, "ravi")).ok).toBe(false)
    expect((await start("stranger", "ravi")).ok).toBe(false)
    const both = await Promise.all([start("hr", "ravi"), start("hr", "ravi")])
    expect(both.filter((r) => r.ok)).toHaveLength(1)
  })

  it("is not started for somebody who left", async () => {
    await db.employee.update({ where: { id: people.ravi.employeeId }, data: { status: "SEPARATED" } })
    expect(await start("hr", "ravi")).toMatchObject({ ok: false, message: "ravi Test has left the company" })
    await db.employee.update({ where: { id: people.ravi.employeeId }, data: { status: "ACTIVE" } })
  })

  it("is seen by HR, the person and the managers above", async () => {
    await start("hr", "ravi")
    expect(await names("hr")).toEqual(["asha", "ravi"])
    expect(await names("boss")).toEqual(["asha"])
    expect(await names("lead")).toEqual(["asha"])
    expect(await names("asha")).toEqual(["asha"])
    expect(await names("stranger")).toEqual([])
    expect((await list("asha")).rows[0].may).toEqual(KEYS)
    expect((await list("boss")).rows[0].may).toEqual(["manager_call", "first_week_goals"])
  })

  it("lets each person tick only their items", async () => {
    expect((await tick("asha", id, "profile")).ok).toBe(true)
    expect((await tick("hr", id, "laptop")).ok).toBe(true)
    expect((await tick("boss", id, "manager_call")).ok).toBe(true)
    expect(await tick("boss", id, "hipaa")).toMatchObject({ ok: false, message: "Only HR or the new joiner can change this item" })
    for (const who of ["ravi", "stranger"]) expect(await tick(who, id, "buddy")).toMatchObject({ ok: false, message: "This checklist was not found. Reload the page." })
    expect((await tick("hr", id, "something")).ok).toBe(false)
    expect((await saved("asha"))!.done.sort()).toEqual(["laptop", "manager_call", "profile"])
    expect((await list("hr")).rows[0].changedBy).toEqual({ name: "boss", code: `boss-${stamp}` })
    expect((await tick("hr", id, "laptop", false)).ok).toBe(true)
    expect((await saved("asha"))!.done).not.toContain("laptop")
  })

  it("keeps every tick made at the same moment", async () => {
    const all = await Promise.all(KEYS.map((k) => tick("hr", id, k)))
    expect(all.every((r) => r.ok)).toBe(true)
    expect((await saved("asha"))!.done.sort()).toEqual([...KEYS].sort())
    expect(await list("hr")).toMatchObject({ counts: { all: 1, complete: 1, pending: 0 }, open: 0, average: 100 })
  })

  it("does not change who changed it when nothing changes", async () => {
    await tick("asha", id, "profile")
    const before = await saved("asha")
    await tick("hr", id, "profile")
    expect(await saved("asha")).toEqual(before)
  })

  it("filters the list and the export the same way", async () => {
    await start("hr", "ravi")
    await tick("asha", id, "laptop")
    expect(await names("hr", { yes: "laptop" })).toEqual(["asha"])
    expect(await names("hr", { no: "laptop" })).toEqual(["ravi"])
    expect(await names("hr", { by: "asha" })).toEqual(["asha"])
    expect(await names("hr", { progress: "complete" })).toEqual([])
    expect((await list("hr", { progress: "complete" })).counts).toEqual({ all: 2, complete: 0, pending: 2 })
    const { ONBOARDING_HEAD, onboardingExport } = await import("@/server/onboarding")
    const rows = await onboardingExport(as("hr"), readOnboardingFilters({ yes: "laptop" }, true))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveLength(ONBOARDING_HEAD.length)
    expect(rows[0][ONBOARDING_HEAD.indexOf("Laptop issued & IT set-up completed")]).toBe("Yes")
  })

  it("is removed only by HR of the same company", async () => {
    for (const who of ["asha", "boss", "stranger"]) expect((await remove(who, id)).ok).toBe(false)
    expect(await saved("asha")).not.toBeNull()
    expect((await remove("hr", id)).ok).toBe(true)
    expect(await saved("asha")).toBeNull()
    expect(await remove("hr", id)).toMatchObject({ ok: false, message: "This checklist was already removed" })
    expect((await tick("hr", id, "buddy")).ok).toBe(false)
  })
})
