// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { readAllocationFilters, readExitFilters } from "@/lib/general"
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
const DAY = 86400000
const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role, boss?: string) {
  const u = await db.user.create({ data: { orgId, email: `${k}-general-${stamp}@example.test`, name: `${k} Test`, role } })
  const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", managerId: boss ? people[boss].employeeId : null } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => (session.actor = people[k]) as Actor
const act = () => import("@/server/actions/allocations-exits")
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const soon = iso(Date.now() + 20 * DAY)

const allocate = async (who: string, k: string, start: string, more: Record<string, unknown> = {}, id?: string) =>
  (await act()).saveAllocationLog(as(who).orgSlug, { employeeId: people[k].employeeId, status: "full_time", region: "AU", line: "Digital Transformation", place: "", start, end: "", draft: false, ...more }, id)
const spans = async (k: string) =>
  (await db.allocation.findMany({ where: { employeeId: people[k].employeeId }, orderBy: { startDate: "asc" } })).map((a) => [a.startDate.toISOString().slice(0, 10), a.endDate?.toISOString().slice(0, 10) ?? null, a.serviceLine])
const allocations = async (who: string, sp: Search = {}) => {
  const a = as(who)
  return (await import("@/server/allocations")).allocationsPage(a, readAllocationFilters(sp, a.role === "HR_ADMIN"))
}
const interview = async (who: string, k: string, more: Record<string, unknown> = {}, id?: string) =>
  (await act()).saveExitInterview(as(who).orgSlug, { employeeId: people[k].employeeId, separation: soon, reason: "better_opportunity", rejoin: "yes", liked: "The team", shared: "", draft: false, version: "", ...more }, id)
const exits = async (who: string, sp: Search = {}) => {
  const a = as(who)
  return (await import("@/server/exit-interviews")).exitsPage(a, readExitFilters(sp, a.role === "HR_ADMIN"))
}

describe.skipIf(!enabled)("General: allocation logs and exit interviews", () => {
  beforeAll(async () => {
    const org = (n: string) => db.organization.create({ data: { name: n, slug: `${n}-${stamp}` } })
    const [a, b] = [await org("general-a"), await org("general-b")]
    await add("hr", a.id, a.slug, "HR_ADMIN")
    await add("boss", a.id, a.slug, "MANAGER")
    await add("asha", a.id, a.slug, "EMPLOYEE", "boss")
    await add("ravi", a.id, a.slug, "EMPLOYEE")
    await add("stranger", b.id, b.slug, "HR_ADMIN")
  }, 60000)
  beforeEach(async () => {
    const orgId = { in: [people.hr.orgId, people.stranger.orgId] }
    for (const t of [db.notification, db.allocation, db.exitInterview, db.clearanceStep, db.clearance] as unknown as { deleteMany: (a: unknown) => Promise<unknown> }[]) await t.deleteMany({ where: { orgId } })
    await db.employee.updateMany({ where: { orgId }, data: { status: "ACTIVE", joinDate: null } })
  })
  afterAll(async () => {
    for (const orgId of new Set(Object.values(people).map((p) => p.orgId))) await db.organization.delete({ where: { id: orgId } }).catch(() => {})
    await db.$disconnect()
  })

  describe("allocation logs", () => {
    it("takes a new service region and location and offers them afterwards, but no comma in a region", async () => {
      expect(await allocate("hr", "ravi", "2025-01-01", { region: "Singapore", place: "Client site" })).toMatchObject({ ok: true })
      const lists = (await allocations("hr")).lists
      expect(lists.regions).toContain("Singapore")
      expect(lists.places).toContain("Client site")
      expect((await allocate("hr", "ravi", "2025-06-01", { region: "A, B" })).ok).toBe(false)
      const r = await (await act()).importGeneral(people.hr.orgSlug, "allocations", [
        { employeeid: `ravi-${stamp}`, status: "Bench", serviceregion: "singapore", serviceline: "Operations", startdate: "2025-09-01" },
      ])
      expect(r.ok).toBe(true)
      expect((await db.allocation.findMany({ where: { employeeId: people.ravi.employeeId }, orderBy: { startDate: "asc" } })).map((x) => x.serviceRegion)).toEqual(["Singapore", "Singapore"])
    })

    it("ends the allocation before a new one, and refuses one that would hide a later one", async () => {
      expect(await allocate("hr", "asha", "2025-01-01")).toMatchObject({ ok: true, message: "Allocation saved" })
      expect((await allocate("hr", "asha", "2026-06-01", { line: "Operations" })).message).toMatch(/The one before now ends on/)
      expect(await spans("asha")).toEqual([["2025-01-01", "2026-05-31", "Digital Transformation"], ["2026-06-01", null, "Operations"]])
      expect((await allocate("hr", "asha", "2026-03-01")).message).toMatch(/already has an allocation from/)
      expect((await allocate("hr", "asha", "2026-07-01", { end: "2026-06-30" })).message).toMatch(/end date cannot be before/)
      // A draft changes nothing else and is not counted
      expect((await allocate("hr", "asha", "2026-09-01", { draft: true })).message).toMatch(/Draft saved/)
      expect((await spans("asha")).filter((s) => s[1] === null)).toHaveLength(2)
      const page = await allocations("hr")
      expect(page.figures.full).toBe(1)
      expect(page.figures.bench).toBe(3) // hr, boss and ravi have no allocation now
    })

    it("lets HR and the managers above change allocations, and shows people only their own", async () => {
      expect((await allocate("boss", "asha", "2026-01-01")).ok).toBe(true)
      expect((await allocate("boss", "ravi", "2026-01-01")).message).toMatch(/only for people who report to you/)
      expect((await allocate("asha", "asha", "2026-02-01")).ok).toBe(false)
      expect((await allocate("stranger", "asha", "2026-02-01")).ok).toBe(false)
      const own = await allocations("asha")
      expect([own.total, own.canAdd, own.rows[0].may]).toEqual([1, false, false])
      expect((await allocations("ravi")).total).toBe(0)
      expect((await allocations("boss")).choices.map((c) => c.name)).toEqual(["asha Test"])
      const id = (await db.allocation.findFirstOrThrow({ where: { employeeId: people.asha.employeeId } })).id
      // The person of an allocation stays, whatever the form sends
      expect((await allocate("hr", "ravi", "2026-01-15", { line: "Management" }, id)).ok).toBe(true)
      expect(await spans("asha")).toEqual([["2026-01-15", null, "Management"]])
      expect(await spans("ravi")).toEqual([])
      expect((await (await act()).removeAllocationLog(as("ravi").orgSlug, id)).ok).toBe(false)
      expect((await (await act()).removeAllocationLog(as("boss").orgSlug, id)).ok).toBe(true)
    })

    it("splits a longer allocation around a short one inside it, and puts it back when that one is removed", async () => {
      await allocate("hr", "asha", "2026-01-01", { line: "Operations", end: "2026-06-30" })
      expect((await allocate("hr", "asha", "2026-02-01", { status: "part_time", line: "Support", end: "2026-02-14" })).message).toMatch(/goes on again from/)
      expect(await spans("asha")).toEqual([["2026-01-01", "2026-01-31", "Operations"], ["2026-02-01", "2026-02-14", "Support"], ["2026-02-15", "2026-06-30", "Operations"]])
      const short = (await db.allocation.findFirstOrThrow({ where: { employeeId: people.asha.employeeId, serviceLine: "Support" } })).id
      // Moved: the old split is undone and made again around the new dates
      expect((await allocate("hr", "asha", "2026-03-01", { status: "part_time", line: "Support", end: "2026-03-10" }, short)).ok).toBe(true)
      expect(await spans("asha")).toEqual([["2026-01-01", "2026-02-28", "Operations"], ["2026-03-01", "2026-03-10", "Support"], ["2026-03-11", "2026-06-30", "Operations"]])
      expect((await (await act()).removeAllocationLog(as("hr").orgSlug, short)).ok).toBe(true)
      expect(await spans("asha")).toEqual([["2026-01-01", "2026-06-30", "Operations"]])
    })

    it("gives the allocation before its end date back when the one that ended it is removed", async () => {
      await allocate("hr", "asha", "2026-01-01")
      await allocate("hr", "asha", "2026-04-01", { line: "Operations" })
      const later = (await db.allocation.findFirstOrThrow({ where: { employeeId: people.asha.employeeId, serviceLine: "Operations" } })).id
      expect((await (await act()).removeAllocationLog(as("hr").orgSlug, later)).ok).toBe(true)
      expect(await spans("asha")).toEqual([["2026-01-01", null, "Digital Transformation"]])
      // Never into an allocation that starts later
      await allocate("hr", "ravi", "2026-01-01", { end: "2026-12-31" })
      await allocate("hr", "ravi", "2026-03-01", { line: "Support", end: "2026-03-31" })
      const rest = await db.allocation.findFirstOrThrow({ where: { employeeId: people.ravi.employeeId, startDate: new Date("2026-04-01") } })
      await allocate("hr", "ravi", "2026-04-01", { line: "Changed", end: "2026-12-31" }, rest.id) // the rest was changed since
      const support = (await db.allocation.findFirstOrThrow({ where: { employeeId: people.ravi.employeeId, serviceLine: "Support" } })).id
      expect((await (await act()).removeAllocationLog(as("hr").orgSlug, support)).ok).toBe(true)
      expect(await spans("ravi")).toEqual([["2026-01-01", "2026-03-31", "Digital Transformation"], ["2026-04-01", "2026-12-31", "Changed"]])
    })

    it("imports a file with long column headers", async () => {
      const long = "pleasetellusanythingelseaboutthisallocationthatwedidnotaskabove"
      const r = await (await act()).importGeneral(as("hr").orgSlug, "allocations", [
        { employeeid: `ravi-${stamp}`, status: "Bench", serviceregion: "UK", serviceline: "Operations", startdate: "2026-01-01", [long]: "Anything" },
      ])
      expect(r).toMatchObject({ ok: true, message: "1 allocation imported" })
    })

    it("imports a file in order of start date and reports the wrong rows", async () => {
      const code = (k: string) => `${k}-${stamp}`
      const r = await (await act()).importGeneral(as("hr").orgSlug, "allocations", [
        { employeeid: code("ravi"), status: "Allocated - Full Time", serviceregion: "uk", serviceline: "Operations", startdate: "01-Jun-2026" },
        { employeeid: `${code("ravi")} - ravi Test`, status: "On Bench", serviceregion: "UK", serviceline: "Operations", startdate: "2026-01-01" },
        { employeeid: "nobody", status: "Bench", serviceregion: "UK", serviceline: "Ops", startdate: "2026-01-01" },
        { employeeid: code("asha"), status: "Contract", serviceregion: "UK", serviceline: "Ops", startdate: "2026-01-01" },
      ])
      expect(r).toMatchObject({ ok: true, message: "2 allocations imported, 2 rows skipped" })
      expect(r.errors!.map((e) => e.row)).toEqual([4, 5])
      expect(await spans("ravi")).toEqual([["2026-01-01", "2026-05-31", "Operations"], ["2026-06-01", null, "Operations"]])
      expect((await (await act()).importGeneral(as("boss").orgSlug, "allocations", [{ employeeid: code("asha") }])).ok).toBe(false)
    })
  })

  describe("exit interviews", () => {
    it("asks what Other means, shows it, and reads free words in an import as Other", async () => {
      expect((await interview("hr", "ravi", { reason: "other", reasonOther: "  " })).ok).toBe(false)
      expect(await interview("hr", "ravi", { reason: "other", reasonOther: "Starting my own business", draft: true })).toMatchObject({ ok: true })
      expect((await exits("hr")).rows[0]).toMatchObject({ reason: "other", reasonOther: "Starting my own business" })
      // Another reason drops the words
      const id = (await db.exitInterview.findFirstOrThrow({ where: { employeeId: people.ravi.employeeId } })).id
      const version = (await exits("hr")).rows[0].version
      expect(await interview("hr", "ravi", { reason: "relocation", reasonOther: "left over", draft: true, version }, id)).toMatchObject({ ok: true })
      expect((await db.exitInterview.findUniqueOrThrow({ where: { id } })).reasonOther).toBeNull()
      await db.exitInterview.deleteMany({ where: { employeeId: people.ravi.employeeId } })
      const r = await (await act()).importGeneral(people.hr.orgSlug, "exits", [
        { employeeid: `ravi-${stamp}`, separationdate: "2025-03-31", reasonforleaving: "Family business" },
        { employeeid: `ravi-${stamp}`, separationdate: "2024-03-31", reasonforleaving: "Other: Moving abroad" },
        { employeeid: `ravi-${stamp}`, separationdate: "2023-03-31", reasonforleaving: "Relocation" },
      ])
      expect(r.ok).toBe(true)
      const saved = await db.exitInterview.findMany({ where: { employeeId: people.ravi.employeeId }, orderBy: { separationDate: "desc" } })
      expect(saved.map((x) => [x.reason, x.reasonOther])).toEqual([["other", "Family business"], ["other", "Moving abroad"], ["relocation", null]])
    })

    it("starts the clearance when it is submitted, and not for a draft", async () => {
      await db.employee.update({ where: { id: people.asha.employeeId }, data: { status: "NOTICE_PERIOD" } })
      expect((await interview("asha", "asha", { draft: true })).message).toMatch(/Draft saved/)
      expect(await db.clearance.count({ where: { employeeId: people.asha.employeeId } })).toBe(0)
      expect((await exits("boss")).total).toBe(0) // a draft is not shown to the manager
      const draft = await db.exitInterview.findFirstOrThrow({ where: { employeeId: people.asha.employeeId } })
      expect((await interview("asha", "asha", { version: draft.updatedAt.toISOString() }, draft.id)).message).toMatch(/clearance of asha Test has started/)
      const saved = await db.exitInterview.findFirstOrThrow({ where: { employeeId: people.asha.employeeId } })
      const clearance = await db.clearance.findFirstOrThrow({ where: { employeeId: people.asha.employeeId } })
      expect([saved.draft, saved.clearanceId, clearance.relievingDate.toISOString().slice(0, 10)]).toEqual([false, clearance.id, soon])
      // The person cannot change it any more; HR can, and it starts no second clearance
      expect((await interview("asha", "asha", { liked: "x", version: saved.updatedAt.toISOString() }, saved.id)).message).toMatch(/Only HR/)
      expect((await interview("hr", "asha", { liked: "Flexible hours", version: saved.updatedAt.toISOString() }, saved.id)).message).toBe("Exit interview saved")
      expect((await interview("hr", "asha", { version: saved.updatedAt.toISOString() }, saved.id)).message).toMatch(/changed this exit interview a moment ago/)
      expect(await db.clearance.count({ where: { employeeId: people.asha.employeeId } })).toBe(1)
      const seen = await exits("boss")
      expect(seen.rows.map((r) => [r.person.name, r.clearance, r.liked, r.may])).toEqual([["asha Test", "open", "Flexible hours", false]])
      expect(await db.notification.count({ where: { userId: people.boss.userId, title: "Exit interview: asha Test" } })).toBe(1)
      expect(await db.notification.count({ where: { userId: people.hr.userId, title: "Exit interview: asha Test" } })).toBe(1)
      expect((await exits("hr")).figures.open).toBe(1)
    })

    it("is filled in by the person for themselves, or by HR, once", async () => {
      expect((await interview("asha", "ravi")).message).toMatch(/only your own/)
      expect((await interview("boss", "asha")).message).toMatch(/only your own/)
      expect((await interview("stranger", "ravi")).ok).toBe(false)
      expect((await interview("hr", "ravi", { separation: "2020-01-01" })).ok).toBe(true) // the clearance fails, the interview stays
      expect(await db.clearance.count({ where: { employeeId: people.ravi.employeeId } })).toBe(0)
      expect((await exits("hr")).rows[0].clearance).toBe("none")
      expect((await interview("hr", "ravi")).message).toMatch(/already has an exit interview/)
      expect((await exits("asha")).choices.map((c) => c.name)).toEqual(["asha Test"])
    })

    it("lets a person submit their own only while serving notice, and never back to a draft", async () => {
      expect((await interview("asha", "asha")).message).toMatch(/once you are serving your notice period/)
      expect(await db.exitInterview.count({ where: { employeeId: people.asha.employeeId } })).toBe(0)
      expect((await interview("asha", "asha", { draft: true })).ok).toBe(true)
      expect(await db.clearance.count({ where: { employeeId: people.asha.employeeId } })).toBe(0)
      // HR submits it for anyone; then it cannot become a draft again
      expect((await interview("hr", "ravi")).message).toMatch(/has started/)
      const saved = await db.exitInterview.findFirstOrThrow({ where: { employeeId: people.ravi.employeeId } })
      expect((await interview("hr", "ravi", { draft: true, version: saved.updatedAt.toISOString() }, saved.id)).message).toMatch(/cannot go back to being a draft/)
      expect((await db.exitInterview.findUniqueOrThrow({ where: { id: saved.id } })).draft).toBe(false)
    })

    it("lets the person write their own when HR only saved a draft", async () => {
      await db.employee.update({ where: { id: people.asha.employeeId }, data: { status: "NOTICE_PERIOD" } })
      expect((await interview("hr", "asha", { liked: "HR notes", draft: true })).ok).toBe(true)
      expect((await exits("asha")).total).toBe(0) // HR's draft is not shown to her
      expect((await interview("asha", "asha", { liked: "My own words" })).message).toMatch(/has started/)
      const all = await db.exitInterview.findMany({ where: { employeeId: people.asha.employeeId } })
      expect(all.map((x) => [x.likedMost, x.draft, x.createdById])).toEqual([["My own words", false, people.asha.userId]])
    })

    it("starts nothing when a submitted or imported interview is changed, and moves the relieving date with the separation date", async () => {
      const r = await (await act()).importGeneral(as("hr").orgSlug, "exits", [{ employeeid: `ravi-${stamp}`, separationdate: soon, reasonforleaving: "Relocation" }])
      expect(r.ok).toBe(true)
      const imported = await db.exitInterview.findFirstOrThrow({ where: { employeeId: people.ravi.employeeId } })
      expect((await interview("hr", "ravi", { liked: "Mentors", version: imported.updatedAt.toISOString() }, imported.id)).message).toBe("Exit interview saved")
      expect(await db.clearance.count({ where: { employeeId: people.ravi.employeeId } })).toBe(0)
      expect(await db.notification.count({ where: { title: "Exit interview: ravi Test" } })).toBe(0)

      expect((await interview("hr", "asha")).message).toMatch(/has started/)
      const saved = await db.exitInterview.findFirstOrThrow({ where: { employeeId: people.asha.employeeId } })
      const later = iso(Date.now() + 40 * DAY)
      expect((await interview("hr", "asha", { separation: later, version: saved.updatedAt.toISOString() }, saved.id)).message).toMatch(/relieving date in the clearance is now/)
      expect((await db.clearance.findFirstOrThrow({ where: { employeeId: people.asha.employeeId } })).relievingDate.toISOString().slice(0, 10)).toBe(later)
      expect(await db.clearance.count({ where: { employeeId: people.asha.employeeId } })).toBe(1)
    })

    it("does not count or link an interview from an earlier stay of a rehired person", async () => {
      await (await act()).importGeneral(as("hr").orgSlug, "exits", [{ employeeid: `ravi-${stamp}`, separationdate: "2023-03-31", reasonforleaving: "Relocation" }])
      // Ravi came back in 2024 and is serving notice again; his clearance of this stay is running
      await db.employee.update({ where: { id: people.ravi.employeeId }, data: { joinDate: new Date("2024-06-01"), status: "NOTICE_PERIOD" } })
      as("hr")
      expect((await (await import("@/server/actions/clearance")).startExit(people.hr.orgSlug, people.ravi.employeeId, soon)).ok).toBe(true)
      const page = await exits("hr")
      expect(page.rows.map((x) => [x.person.name, x.clearance])).toEqual([["ravi Test", "none"]])
      expect(page.figures.pending).toBe(1) // the old interview is not this stay's
      expect((await interview("hr", "ravi")).message).toMatch(/was already running, so it was linked/)
      expect((await exits("hr")).figures.pending).toBe(0)
    })

    it("links a clearance that was already running, and imports past interviews without starting one", async () => {
      as("hr")
      expect((await (await import("@/server/actions/clearance")).startExit(people.hr.orgSlug, people.asha.employeeId, soon)).ok).toBe(true)
      expect((await interview("hr", "asha")).message).toMatch(/was already running, so it was linked/)
      expect(await db.clearance.count({ where: { employeeId: people.asha.employeeId } })).toBe(1)
      const r = await (await act()).importGeneral(as("hr").orgSlug, "exits", [
        { employeeid: `ravi-${stamp}`, separationdate: "15-Jan-2025", reasonforleaving: "Higher studies", wouldrejoin: "Maybe", likedmost: "Mentors" },
        { employeeid: `ravi-${stamp}`, separationdate: "15-Jan-2025", reasonforleaving: "Higher studies" },
        { employeeid: `boss-${stamp}`, separationdate: "15-Jan-2025", reasonforleaving: "" },
        { employeeid: `boss-${stamp}`, separationdate: "16-Jan-2025", reasonforleaving: "Boredom" },
      ])
      // An empty reason is skipped; words not in the list become Other
      expect(r).toMatchObject({ ok: true, message: "2 exit interviews imported, 2 rows skipped" })
      expect(await db.exitInterview.findFirst({ where: { employeeId: people.boss.employeeId }, select: { reason: true, reasonOther: true } })).toEqual({ reason: "other", reasonOther: "Boredom" })
      expect(await db.clearance.count({ where: { employeeId: people.ravi.employeeId } })).toBe(0)
      const f = await exits("hr", { reason: "higher_studies", rejoin: "maybe" })
      expect(f.rows.map((x) => [x.person.name, x.liked])).toEqual([["ravi Test", "Mentors"]])
    })
  })
})
