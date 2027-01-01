// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { mkdtemp, readdir, rm } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { readRequestFilters } from "@/lib/hr-desk"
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
let folder = ""
const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role, boss?: string) {
  const u = await db.user.create({ data: { orgId, email: `${k}-desk-${stamp}@example.test`, name: k, role } })
  const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", managerId: boss ? people[boss].employeeId : null } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => (session.actor = people[k]) as Actor
const pdf = (size = 20) => new File([new TextEncoder().encode("%PDF-1.7 ".padEnd(size, "x"))], "proof.pdf")

/** Sends the form as the browser does. */
async function raise(who: string, more: Record<string, string | File> = {}, headers: Record<string, string> = {}) {
  const a = as(who)
  const form = new FormData()
  const fields = { orgSlug: a.orgSlug, employeeId: people[who].employeeId, raisedAt: "", category: "Leave", description: `Request of ${who}`, proposedSolution: "", priority: "", isPrivate: "no", ...more }
  for (const [k, v] of Object.entries(fields)) form.set(k, v)
  const { POST } = await import("@/app/api/hr-requests/route")
  const res = await POST(new NextRequest("http://localhost/api/hr-requests", { method: "POST", body: form, headers }))
  return { status: res.status, ...((await res.json()) as { ok: boolean; message?: string }) }
}
const list = async (who: string, sp: Search = {}, open?: string) => {
  const a = as(who)
  return (await import("@/server/hr-desk")).requestsPage(a, readRequestFilters(sp, a.role === "HR_ADMIN"), open)
}
const texts = async (who: string, sp: Search = {}) => (await list(who, sp)).rows.map((r) => r.description).sort()
const answer = async (who: string, id: string, status: string, resolution: string, seen: string) => {
  as(who)
  return (await import("@/server/actions/hr-desk")).answerHrRequest(people[who].orgSlug, id, { status, resolution, seen })
}
const rate = async (who: string, id: string, n: number) => {
  as(who)
  return (await import("@/server/actions/hr-desk")).rateHrRequest(people[who].orgSlug, id, n)
}
const opens = async (who: string, id: string) => {
  as(who)
  const { GET } = await import("@/app/api/hr-requests/[id]/route")
  const res = await GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id }) })
  await res.body?.cancel()
  return res.status
}
const notices = async (who: string) => (await db.notification.findMany({ where: { userId: people[who].userId }, orderBy: { createdAt: "asc" } })).map((n) => n.title)

describe.skipIf(!enabled)("HR support requests", () => {
  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "hrms-desk-"))
    process.env.DOCUMENT_STORAGE = "local"
    process.env.DOCUMENT_LOCAL_DIR = folder
    const org = (n: string) => db.organization.create({ data: { name: n, slug: `${n}-${stamp}` } })
    const [a, b] = [await org("desk-a"), await org("desk-b")]
    await add("hr", a.id, a.slug, "HR_ADMIN")
    await add("boss", a.id, a.slug, "MANAGER")
    await add("lead", a.id, a.slug, "EMPLOYEE", "boss")
    await add("asha", a.id, a.slug, "EMPLOYEE", "lead")
    await add("ravi", a.id, a.slug, "EMPLOYEE")
    await add("stranger", b.id, b.slug, "HR_ADMIN")
  }, 60000)
  const all = () => ({ orgId: { in: [people.hr.orgId, people.stranger.orgId] } })
  beforeEach(async () => {
    await db.hrRequest.deleteMany({ where: all() })
    await db.notification.deleteMany({ where: all() })
  })
  afterAll(async () => {
    for (const t of ["auditLog", "notification", "hrRequest", "employee", "user"] as const) await (db[t] as unknown as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: all() })
    await db.organization.deleteMany({ where: { id: all().orgId } })
    await db.$disconnect()
    await rm(folder, { recursive: true, force: true })
  })

  it("shows requests to the person, the managers above and HR", async () => {
    for (const who of ["boss", "lead", "asha", "ravi"]) expect((await raise(who)).status).toBe(200)
    const of = (...w: string[]) => w.map((x) => `Request of ${x}`)
    expect(await texts("hr")).toEqual(of("asha", "boss", "lead", "ravi"))
    expect(await texts("boss")).toEqual(of("asha", "boss", "lead"))
    expect(await texts("boss", { showing: "direct" })).toEqual(of("lead"))
    expect(await texts("asha")).toEqual(of("asha"))
    expect(await texts("asha", { showing: "all" })).toEqual(of("asha"))
    expect(await texts("stranger")).toEqual([])
    expect(await notices("hr")).toEqual(Array(4).fill("New HR request"))
  })

  it("keeps a private request and its file away from the managers", async () => {
    expect((await raise("asha", { isPrivate: "yes", description: "About my manager", priority: "High", file: pdf() })).ok).toBe(true)
    const { id } = await db.hrRequest.findFirstOrThrow({ where: all() })
    for (const who of ["lead", "boss", "ravi", "stranger"]) {
      const r = await list(who, {}, id)
      expect([who, r.rows.length, r.counts.all, r.high, r.opened]).toEqual([who, 0, 0, 0, null])
      expect([who, await opens(who, id)]).toEqual([who, 404])
    }
    for (const who of ["asha", "hr"]) {
      expect((await list(who, {}, id)).opened?.description).toBe("About my manager")
      expect(await opens(who, id)).toBe(200)
    }
    // The same file, once it is not private
    await db.hrRequest.update({ where: { id }, data: { isPrivate: false } })
    expect([await opens("lead", id), await opens("boss", id), await opens("ravi", id), await opens("stranger", id)]).toEqual([200, 200, 404, 404])
  })

  it("lets only HR raise one for somebody else", async () => {
    const forAsha = { employeeId: people.asha.employeeId }
    for (const who of ["ravi", "lead", "stranger"]) expect((await raise(who, forAsha)).ok).toBe(false)
    expect(await db.hrRequest.count({ where: all() })).toBe(0)
    expect((await raise("hr", forAsha)).ok).toBe(true)
    expect((await list("asha")).rows[0]).toMatchObject({ own: true, raisedBy: "hr" })
    expect(await notices("asha")).toEqual(["HR raised a request for you"])
  })

  it("refuses a wrong form, and leaves no file behind", async () => {
    const before = (await readdir(folder, { recursive: true })).length
    const wrong: [Record<string, string | File>, RegExp][] = [
      [{ category: "" }, /HR category/], [{ category: "Gossip" }, /HR category/], [{ priority: "Urgent" }, /priority/], [{ description: "  hi " }, /at least 5/],
      [{ description: "x".repeat(2001) }, /2000/], [{ raisedAt: "2999-01-01T10:00" }, /future/], [{ raisedAt: "2001-01-01T10:00" }, /year ago/], [{ raisedAt: "soon" }, /date and time/],
      [{ employeeId: "" }, /employee/], [{ file: new File(["MZ"], "virus.pdf") }, /PDF, JPG/], [{ file: pdf(5 * 1024 * 1024 + 1) }, /5 MB/],
    ]
    for (const [more, text] of wrong) {
      const r = await raise("asha", more)
      expect([r.ok, r.message]).toEqual([false, expect.stringMatching(text)])
    }
    expect((await raise("asha", {}, { "sec-fetch-site": "cross-site" })).status).toBe(403)
    expect((await raise("asha", { orgSlug: people.stranger.orgSlug })).status).toBe(403)
    expect(await db.hrRequest.count({ where: all() })).toBe(0)
    expect((await readdir(folder, { recursive: true })).length).toBe(before)
  })

  it("is answered by HR, on the version HR saw, and then rated", async () => {
    await raise("asha")
    const first = (await list("hr")).rows[0]
    expect(await rate("asha", first.id, 5)).toMatchObject({ ok: false })
    for (const who of ["asha", "boss", "stranger"]) expect((await answer(who, first.id, "COMPLETED", "Done", first.seen)).ok).toBe(false)
    expect((await answer("hr", first.id, "COMPLETED", " ", first.seen)).message).toMatch(/how it was resolved/)
    expect((await answer("hr", first.id, "DELETED", "x", first.seen)).ok).toBe(false)
    expect((await answer("hr", first.id, "IN_PROGRESS", "", first.seen)).ok).toBe(true)
    expect((await answer("hr", first.id, "COMPLETED", "Old page", first.seen)).message).toMatch(/Reload/)
    const second = (await list("hr")).rows[0]
    const both = await Promise.all([answer("hr", first.id, "COMPLETED", "A", second.seen), answer("hr", first.id, "COMPLETED", "B", second.seen)])
    expect(both.filter((r) => r.ok).length).toBe(1)
    expect(await notices("asha")).toEqual(["HR updated your request", "HR completed your request"])

    for (const n of [0, 6, 2.5]) expect((await rate("asha", first.id, n)).ok).toBe(false)
    for (const who of ["lead", "hr", "stranger"]) expect((await rate(who, first.id, 1)).ok).toBe(false)
    expect((await rate("asha", first.id, 4)).ok).toBe(true)
    const third = (await list("asha")).rows[0]
    expect(third).toMatchObject({ status: "COMPLETED", rating: 4, respondedBy: "hr" })
    // Opened again: the old rating is not about the new answer
    expect((await answer("hr", first.id, "OPEN", "", third.seen)).ok).toBe(true)
    expect((await list("asha")).rows[0]).toMatchObject({ status: "OPEN", rating: null, respondedBy: null, resolution: null })
  })

  it("counts, filters and pages", async () => {
    for (let i = 0; i < 30; i++)
      await db.hrRequest.create({
        data: { orgId: people.hr.orgId, employeeId: people.asha.employeeId, createdById: people.asha.userId, raisedAt: new Date(Date.UTC(2026, 10, i + 1, 6)), category: i % 2 ? "Leave" : "Payroll", priority: i < 3 ? "High" : null, description: `No ${i}`, status: i < 10 ? "COMPLETED" : "OPEN" },
      })
    const r = await list("hr")
    expect([r.rows.length, r.total, r.pages, r.high, r.rows[0].description]).toEqual([25, 30, 2, 3, "No 29"])
    expect(r.counts).toEqual({ all: 30, OPEN: 20, IN_PROGRESS: 0, COMPLETED: 10 })
    expect((await list("hr", { page: "2" })).rows.length).toBe(5)
    expect((await list("hr", { page: "99" })).page).toBe(2)
    // The buttons keep their numbers when one of them is chosen
    const done = await list("hr", { status: "COMPLETED", category: "Leave" })
    expect([done.total, done.counts.all, done.counts.OPEN]).toEqual([5, 15, 10])
    expect(await texts("hr", { raisedFrom: "2026-11-03", raisedTo: "2026-11-04" })).toEqual(["No 2", "No 3"])
    expect((await list("hr", { manager: people.boss.employeeId })).total).toBe(30)
    expect((await list("hr", { manager: people.ravi.employeeId })).total).toBe(0)
  })

  it("exports what the page shows, not for employees", async () => {
    await raise("asha", { description: "=1+1 is a formula", isPrivate: "yes" })
    await raise("lead", { description: "Open one" })
    const get = async (who: string, q = "") => {
      const a = as(who)
      const { GET } = await import("@/app/api/export/hr-requests/route")
      const res = await GET(new Request(`http://localhost/api/export/hr-requests?orgSlug=${a.orgSlug}${q}`))
      return { status: res.status, text: await res.text() }
    }
    expect((await get("asha")).status).toBe(404)
    const hr = await get("hr")
    expect(hr.text).toContain("'=1+1 is a formula")
    expect(hr.text.trim().split("\r\n").length).toBe(3)
    const boss = await get("boss")
    expect(boss.text).toContain("Open one")
    expect(boss.text).not.toContain("formula")
  })

  it("sends new HR questions here, not to the help desk", async () => {
    as("asha")
    const { createTicket } = await import("@/server/actions/helpdesk")
    expect((await createTicket(people.asha.orgSlug, { title: "Question", description: "About my leave", category: "HR" })).message).toMatch(/HR Desk/)
  })
})
