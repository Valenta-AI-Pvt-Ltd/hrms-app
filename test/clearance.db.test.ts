// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { readClearanceFilters, STEP_KEYS, type Item, type StepKey } from "@/lib/clearance"
import { DAY_MS, isoDay } from "@/lib/dates"
import type { Search } from "@/lib/it-assets"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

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
  const u = await db.user.create({ data: { orgId, email: `${k}-clearance-${stamp}@example.test`, name: k, role } })
  const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", joinDate: new Date("2024-01-01"), managerId: boss ? people[boss].employeeId : null } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => (session.actor = people[k]) as Actor
const inDays = (n: number) => isoDay(new Date(Date.now() + n * DAY_MS))
const actions = () => import("@/server/actions/clearance")
const start = async (who: string, leaver: string, day = inDays(10)) => (await actions()).startExit(as(who).orgSlug, people[leaver].employeeId, day)
const choose = async (who: string, step: string, ...ks: string[]) => (await actions()).saveSigners(as(who).orgSlug, step, ks.map((k) => people[k].employeeId))
const stepRow = (id: string, step: StepKey) => db.clearanceStep.findUniqueOrThrow({ where: { clearanceId_step: { clearanceId: id, step } } })
async function save(who: string, id: string, step: StepKey, sign: boolean, change: (i: Item) => Item = (i) => ({ ...i, status: "DONE" }), seen?: string) {
  const row = await stepRow(id, step)
  return (await actions()).saveClearanceStep(as(who).orgSlug, id, step, { items: (row.items as Item[]).map(change), sign, seen: seen ?? row.updatedAt.toISOString() })
}
const sign = (who: string, id: string, step: StepKey) => save(who, id, step, true)
const list = async (who: string, sp: Search = {}) => {
  const a = as(who)
  const [{ clearancePage }, { loadSigners, seesAllWith }] = [await import("@/server/clearance"), await import("@/server/clearance-signers")]
  const signers = await loadSigners(a.orgId)
  return clearancePage(a, readClearanceFilters(sp, seesAllWith(a, signers)), signers)
}
const names = async (who: string, sp: Search = {}) => (await list(who, sp)).rows.map((r) => r.person.name.split(" ")[0]).sort()
const of = (k: string) => db.clearance.findFirst({ where: { employeeId: people[k].employeeId } })
const notices = async (who: string) => (await db.notification.findMany({ where: { userId: people[who].userId }, orderBy: { createdAt: "asc" } })).map((n) => n.title)
const GONE = { ok: false, message: "This clearance was not found. Reload the page." }

describe.skipIf(!enabled)("Exit clearance", () => {
  let id = ""
  beforeAll(async () => {
    const org = (n: string) => db.organization.create({ data: { name: n, slug: `${n}-${stamp}` } })
    const [a, b] = [await org("clearance-a"), await org("clearance-b")]
    await add("hr", a.id, a.slug, "HR_ADMIN")
    await add("hr2", a.id, a.slug, "HR_MANAGER")
    await add("boss", a.id, a.slug, "MANAGER")
    await add("lead", a.id, a.slug, "EMPLOYEE", "boss")
    await add("asha", a.id, a.slug, "EMPLOYEE", "lead")
    await add("ravi", a.id, a.slug, "EMPLOYEE")
    await add("tech", a.id, a.slug, "EMPLOYEE")
    await add("stranger", b.id, b.slug, "HR_ADMIN")
  }, 60000)
  beforeEach(async () => {
    const orgId = { in: [people.hr.orgId, people.stranger.orgId] }
    await db.clearance.deleteMany({ where: { orgId } })
    await db.clearanceSigner.deleteMany({ where: { orgId } })
    expect(await choose("hr", "it", "tech")).toMatchObject({ ok: true })
    expect(await start("hr", "asha")).toMatchObject({ ok: true, message: "The clearance of asha Test has started." })
    id = (await of("asha"))!.id
  })
  afterAll(async () => {
    for (const orgId of new Set(Object.values(people).map((p) => p.orgId))) await db.organization.delete({ where: { id: orgId } }).catch(() => {})
    await db.$disconnect()
  })

  it("is started by HR, once for each exit", async () => {
    expect(await notices("asha")).toContain("Your exit clearance has started")
    expect(await notices("lead")).toContain("Sign-off needed: Manager handover")
    expect(await start("hr", "asha")).toMatchObject({ ok: false, message: "The clearance of asha Test was already started" })
    for (const who of ["lead", "asha", "tech", "stranger"]) expect((await start(who, "ravi")).ok).toBe(false)
    expect(await start("hr", "stranger")).toMatchObject({ ok: false, message: "Choose the employee from the list" })
    const both = await Promise.all([start("hr", "ravi"), start("hr", "ravi")])
    expect(both.filter((r) => r.ok)).toHaveLength(1)
    expect(await db.clearance.count({ where: { employeeId: people.ravi.employeeId } })).toBe(1)
  })

  it("needs a relieving date that can be true", async () => {
    expect(await start("hr", "ravi", "")).toMatchObject({ ok: false, message: "Choose the relieving date" })
    expect(await start("hr", "ravi", "2023-12-31")).toMatchObject({ ok: false, message: "The relieving date is before the joining date" })
    expect(await start("hr", "ravi", inDays(400))).toMatchObject({ ok: false, message: "The relieving date must be within a year of today" })
    expect((await start("hr", "ravi", inDays(-20))).ok).toBe(true)
    expect((await list("hr")).figures).toMatchObject({ open: 2, overdue: 1 })
  })

  it("is seen by HR, the signers, the person and the managers above", async () => {
    await start("hr", "ravi")
    for (const who of ["hr", "tech"]) expect(await names(who)).toEqual(["asha", "ravi"])
    for (const who of ["boss", "lead", "asha"]) expect(await names(who)).toEqual(["asha"])
    expect(await names("stranger")).toEqual([])
    const may = async (who: string) => (await list(who, { q: "asha" })).rows[0].steps.filter((s) => s.may).map((s) => s.key)
    expect(await may("hr")).toEqual(STEP_KEYS)
    expect(await may("lead")).toEqual(["manager"])
    expect(await may("tech")).toEqual(["it"])
    for (const who of ["boss", "asha"]) expect(await may(who)).toEqual([])
    const { deskCounts } = await import("@/server/hr-desk")
    expect([(await deskCounts(as("tech"))).clearance, (await deskCounts(as("lead"))).clearance, (await deskCounts(as("stranger"))).clearance]).toEqual([2, 1, 0])
  })

  it("goes through the sign-offs in their order", async () => {
    expect(await sign("tech", id, "it")).toMatchObject({ ok: false, message: "Manager handover has to be signed off first" })
    expect(await save("tech", id, "it", false)).toMatchObject({ ok: true, message: "Saved" }) // filling in early is fine
    expect(await save("lead", id, "manager", true, (i) => i)).toMatchObject({ ok: false, message: "3 items are still pending. Choose Done or Not applicable." })
    await db.notification.deleteMany({ where: { orgId: people.hr.orgId } })
    expect(await sign("lead", id, "manager")).toMatchObject({ ok: true, message: "Signed off" })
    expect(await notices("tech")).toEqual(["Sign-off needed: IT assets returned"])
    expect((await sign("tech", id, "it")).ok).toBe(true)
    expect(await notices("hr2")).toEqual(["Sign-off needed: Admin & access"]) // nobody is chosen for Admin
    for (const s of ["admin", "finance", "hr"] as const) expect((await sign("hr", id, s)).ok).toBe(true)
    expect((await of("asha"))!.clearedAt).not.toBeNull()
    expect(await notices("asha")).toEqual(["Your exit clearance is complete"])
    expect(await list("hr")).toMatchObject({ figures: { open: 0, cleared: 1, overdue: 0 }, rows: [{ cleared: true, next: null }] })
  })

  it("lets each team sign only for itself, and nobody for themselves", async () => {
    expect(await sign("tech", id, "manager")).toMatchObject({ ok: false, message: "Only Reporting manager or HR can do this" })
    expect(await save("lead", id, "hr", false)).toMatchObject({ ok: false, message: "Only HR can do this" })
    for (const who of ["boss", "ravi", "stranger"]) expect(await sign(who, id, "manager")).toMatchObject(GONE)
    expect((await sign("asha", id, "manager")).ok).toBe(false)
    await start("hr", "hr2")
    const own = (await of("hr2"))!.id
    expect(await sign("hr2", own, "manager")).toMatchObject({ ok: false, message: "You cannot change or sign off your own clearance" })
    expect((await (await actions()).removeExit(as("hr2").orgSlug, own)).ok).toBe(false)
  })

  it("shows remarks only to HR and the team that wrote them", async () => {
    await save("tech", id, "it", false, (i) => ({ ...i, remarks: "screen broken" }))
    const remark = async (who: string) => (await list(who)).rows[0].steps[1].items[0].remarks
    expect([await remark("hr"), await remark("tech")]).toEqual(["screen broken", "screen broken"])
    expect([await remark("asha"), await remark("lead")]).toEqual(["", ""])
    const log = await db.auditLog.findMany({ where: { orgId: people.hr.orgId, entityId: id } })
    expect(log.length).toBeGreaterThan(1)
    expect(JSON.stringify(log)).not.toContain("screen broken")
  })

  it("never overwrites a change nobody saw", async () => {
    const seen = (await stepRow(id, "manager")).updatedAt.toISOString()
    const both = await Promise.all([save("lead", id, "manager", false, (i) => ({ ...i, remarks: "one" }), seen), save("hr", id, "manager", false, (i) => ({ ...i, remarks: "two" }), seen)])
    expect(both.filter((r) => r.ok)).toHaveLength(1)
    const twice = (await stepRow(id, "manager")).updatedAt.toISOString()
    const signed = await Promise.all([1, 2].map(() => save("hr", id, "manager", true, undefined, twice)))
    expect(signed.filter((r) => r.ok)).toHaveLength(1)
  })

  it("can be opened again by HR", async () => {
    for (const s of STEP_KEYS) expect((await sign("hr", id, s)).ok).toBe(true)
    const reopen = async (who: string) => (await actions()).reopenClearanceStep(as(who).orgSlug, id, "it")
    for (const who of ["tech", "lead", "stranger"]) expect((await reopen(who)).ok).toBe(false)
    expect((await reopen("hr")).ok).toBe(true)
    expect((await of("asha"))!.clearedAt).toBeNull()
    expect((await list("hr")).rows[0]).toMatchObject({ next: "it", signed: ["manager", "admin", "finance", "hr"] })
    expect((await sign("tech", id, "it")).ok).toBe(true)
    expect((await of("asha"))!.clearedAt).not.toBeNull()
  })

  it("starts again for a person who was hired again", async () => {
    for (const s of STEP_KEYS) await sign("hr", id, s)
    expect((await start("hr", "asha")).ok).toBe(false) // cleared, but the last day is still to come
    await db.clearance.update({ where: { id }, data: { relievingDate: new Date(inDays(-30)) } })
    expect((await start("hr", "asha")).ok).toBe(true)
  })

  it("changes the relieving date and is removed only by HR of the same company", async () => {
    const { changeRelievingDate, removeExit } = await actions()
    for (const who of ["asha", "lead", "tech"]) expect((await changeRelievingDate(as(who).orgSlug, id, inDays(20))).ok).toBe(false)
    expect(await changeRelievingDate(as("stranger").orgSlug, id, inDays(20))).toMatchObject(GONE)
    expect((await changeRelievingDate(as("hr").orgSlug, id, inDays(20))).ok).toBe(true)
    expect(isoDay((await of("asha"))!.relievingDate)).toBe(inDays(20))
    for (const who of ["asha", "lead", "tech", "stranger"]) expect((await removeExit(as(who).orgSlug, id)).ok).toBe(false)
    expect((await removeExit(as("hr").orgSlug, id)).ok).toBe(true)
    expect(await db.clearanceStep.count({ where: { clearanceId: id } })).toBe(0)
  })

  it("lets HR choose who signs, from the same company", async () => {
    for (const who of ["tech", "lead"]) expect((await choose(who, "finance", "ravi")).ok).toBe(false)
    expect(await choose("hr", "finance", "ravi", "stranger")).toMatchObject({ ok: false, message: "Choose people from the list who can sign in" })
    expect((await choose("hr", "hr", "ravi")).ok).toBe(false)
    expect((await choose("hr", "it", "ravi")).ok).toBe(true)
    expect(await notices("ravi")).toContain("You now sign off for IT")
    expect(await names("tech")).toEqual([]) // no longer a signer
    expect(await names("ravi")).toEqual(["asha"])
    await db.employee.update({ where: { id: people.ravi.employeeId }, data: { status: "SEPARATED" } })
    expect((await list("hr")).rows[0].steps[1].signer).toBe("IT")
    await db.employee.update({ where: { id: people.ravi.employeeId }, data: { status: "ACTIVE" } })
  })

  it("filters the list and the export the same way", async () => {
    await start("hr", "ravi", inDays(40))
    await sign("lead", id, "manager")
    expect(await names("hr", { pending: "it" })).toEqual(["asha"])
    expect(await names("hr", { progress: "not_started" })).toEqual(["ravi"])
    expect(await names("hr", { reportingTo: people.lead.employeeId })).toEqual(["asha"])
    expect(await names("hr", { reportingTo: people.boss.employeeId })).toEqual([])
    expect(await names("hr", { manager: people.boss.employeeId })).toEqual(["asha"])
    expect(await names("hr", { relievingFrom: inDays(30) })).toEqual(["ravi"])
    const [{ CLEARANCE_HEAD, clearanceExport }, { loadSigners }] = [await import("@/server/clearance"), await import("@/server/clearance-signers")]
    const rows = await clearanceExport(as("hr"), readClearanceFilters({ pending: "it" }, true), await loadSigners(people.hr.orgId))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveLength(CLEARANCE_HEAD.length)
    expect(rows[0][CLEARANCE_HEAD.indexOf("Pending with")]).toBe("IT")
    expect(rows[0][CLEARANCE_HEAD.indexOf("Manager handover")]).toMatch(/^Signed by lead on /)
  })
})
