// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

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
async function add(k: string, orgId: string, orgSlug: string, role: Role) {
  const u = await db.user.create({ data: { orgId, email: `${k}-cases-${stamp}@example.test`, name: `${k} Test`, role, isActive: true } })
  const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test" } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => (session.actor = people[k]) as Actor
const act = () => import("@/server/actions/helpdesk-cases")
const srv = () => import("@/server/helpdesk-cases")

const addCat = (who: string, more: Record<string, unknown> = {}) =>
  act().then((m) => m.saveCategoryAction(as(who).orgSlug, { name: "General Queries", description: "Ask anything", icon: "HelpCircle", active: true, ...more }))
const cats = (who: string) => db.helpDeskCategory.findMany({ where: { orgId: people[who].orgId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] })

describe.skipIf(!enabled)("Help desk: Ask Us, FAQ and cases", () => {
  beforeAll(async () => {
    const org = (n: string) => db.organization.create({ data: { name: n, slug: `${n}-${stamp}` } })
    const [a, b] = [await org("cases-a"), await org("cases-b")]
    await add("hr", a.id, a.slug, "HR_ADMIN")
    await add("emp", a.id, a.slug, "EMPLOYEE")
    await add("hr2", a.id, a.slug, "HR_MANAGER") // has help desk notices switched off
    await db.userPreference.create({ data: { userId: people.hr2.userId, orgId: a.id, muted: ["helpdesk"] } })
    await add("stranger", b.id, b.slug, "HR_ADMIN")
  }, 60000)
  beforeEach(async () => {
    const orgId = { in: [people.hr.orgId, people.stranger.orgId] }
    await db.notification.deleteMany({ where: { orgId } })
    await db.ticketReply.deleteMany({ where: { orgId } })
    await db.helpDeskTicket.deleteMany({ where: { orgId } })
    await db.helpDeskFaq.deleteMany({ where: { orgId } })
    await db.helpDeskCategory.deleteMany({ where: { orgId } })
  })
  afterAll(async () => {
    if (enabled) await db.$disconnect()
  })

  it("HR adds a category; an employee cannot", async () => {
    expect((await addCat("hr")).ok).toBe(true)
    expect((await cats("hr"))).toHaveLength(1)
    const no = await addCat("emp", { name: "Sneaky" })
    expect(no.ok).toBe(false)
    expect((await cats("hr"))).toHaveLength(1)
  })

  it("refuses a duplicate category name in the same company", async () => {
    await addCat("hr")
    const dup = await addCat("hr")
    expect(dup.ok).toBe(false)
    expect(dup.message).toMatch(/already exists/)
  })

  it("Ask Us shows only active categories, in order", async () => {
    await addCat("hr", { name: "Alpha" })
    await addCat("hr", { name: "Beta", active: false })
    await addCat("hr", { name: "Gamma" })
    const shown = await (await srv()).askUsCategories(as("emp"))
    expect(shown.map((c) => c.name)).toEqual(["Alpha", "Gamma"]) // Beta hidden, order kept
  })

  it("moving a category swaps its place", async () => {
    await addCat("hr", { name: "First" })
    await addCat("hr", { name: "Second" })
    const second = (await cats("hr")).find((c) => c.name === "Second")!
    await (await act()).moveCategoryAction(as("hr").orgSlug, second.id, "up")
    expect((await cats("hr")).map((c) => c.name)).toEqual(["Second", "First"])
  })

  it("the first category starts at 0, like the starter ones", async () => {
    await addCat("hr", { name: "Only" })
    expect((await cats("hr"))[0].order).toBe(0)
  })

  it("moving after a delete moves one place, not to the top", async () => {
    for (const name of ["General", "Attendance", "IT", "Finance", "Letters"]) await addCat("hr", { name })
    const before = await cats("hr")
    await (await act()).removeCategoryAction(as("hr").orgSlug, before.find((c) => c.name === "Attendance")!.id)
    await (await act()).removeCategoryAction(as("hr").orgSlug, before.find((c) => c.name === "IT")!.id)
    await (await act()).moveCategoryAction(as("hr").orgSlug, before.find((c) => c.name === "Letters")!.id, "up")
    const after = await cats("hr")
    expect(after.map((c) => c.name)).toEqual(["General", "Letters", "Finance"])
    expect(after.map((c) => c.order)).toEqual([0, 1, 2])
  })

  it("with no categories, a general request can be raised; with categories it cannot", async () => {
    const general = await (await act()).raiseCaseAction(as("emp").orgSlug, { categoryId: "", title: "Payslip question", description: "Where do I find my payslip?" })
    expect(general.ok).toBe(true)
    const ticket = await db.helpDeskTicket.findFirst({ where: { orgId: people.emp.orgId } })
    expect(ticket?.category).toBe("General")
    expect(ticket?.categoryId).toBeNull()

    await addCat("hr", { name: "IT Support" })
    const refused = await (await act()).raiseCaseAction(as("emp").orgSlug, { categoryId: "", title: "Another one", description: "Should pick a category" })
    expect(refused.ok).toBe(false)
  })

  it("a new request tells every HR user, except those who muted help desk notices", async () => {
    await addCat("hr", { name: "IT Support" })
    const cat = (await cats("hr"))[0]
    await (await act()).raiseCaseAction(as("emp").orgSlug, { categoryId: cat.id, title: "Laptop issue", description: "My laptop will not start" })
    const told = await db.notification.findMany({ where: { orgId: people.hr.orgId, type: "helpdesk" }, select: { userId: true } })
    expect(told.map((n) => n.userId)).toEqual([people.hr.userId])
  })

  it("an employee raises a request under an active category; an inactive one is refused", async () => {
    await addCat("hr", { name: "IT Support" })
    await addCat("hr", { name: "Closed", active: false })
    const list = await cats("hr")
    const it = list.find((c) => c.name === "IT Support")!
    const closed = list.find((c) => c.name === "Closed")!

    const bad = await (await act()).raiseCaseAction(as("emp").orgSlug, { categoryId: closed.id, title: "Need help", description: "My laptop is broken" })
    expect(bad.ok).toBe(false)

    const ok = await (await act()).raiseCaseAction(as("emp").orgSlug, { categoryId: it.id, title: "Laptop issue", description: "My laptop will not start" })
    expect(ok.ok).toBe(true)
    const ticket = await db.helpDeskTicket.findFirst({ where: { orgId: people.emp.orgId, createdById: people.emp.userId } })
    expect(ticket?.categoryId).toBe(it.id)
    expect(ticket?.category).toBe("IT Support")

    const mine = await (await srv()).myRequests(as("emp"))
    expect(mine.map((r) => r.title)).toContain("Laptop issue")
  })

  it("removing a category keeps its tickets, with the link cleared", async () => {
    await addCat("hr", { name: "Letters" })
    const cat = (await cats("hr"))[0]
    await (await act()).raiseCaseAction(as("emp").orgSlug, { categoryId: cat.id, title: "Experience letter", description: "Please share my experience letter" })
    await (await act()).removeCategoryAction(as("hr").orgSlug, cat.id)
    expect((await cats("hr"))).toHaveLength(0)
    const ticket = await db.helpDeskTicket.findFirst({ where: { orgId: people.emp.orgId } })
    expect(ticket).not.toBeNull()
    expect(ticket?.categoryId).toBeNull() // link cleared, ticket kept
    expect(ticket?.category).toBe("Letters") // the name stays as typed on the ticket
  })

  it("FAQs: HR adds, the list shows only published, category link is checked", async () => {
    await addCat("hr", { name: "Attendance" })
    const cat = (await cats("hr"))[0]
    const okFaq = await (await act()).saveFaqAction(as("hr").orgSlug, { question: "How do I check attendance?", answer: "Open the Attendance page.", categoryId: cat.id, published: true })
    expect(okFaq.ok).toBe(true)
    await (await act()).saveFaqAction(as("hr").orgSlug, { question: "A draft question here?", answer: "Not shown yet.", categoryId: null, published: false })

    const shown = await (await srv()).faqList(as("emp"))
    expect(shown.map((f) => f.question)).toEqual(["How do I check attendance?"]) // only the published one
    expect(shown[0].category).toBe("Attendance")

    const badCat = await (await act()).saveFaqAction(as("hr").orgSlug, { question: "Bad category link?", answer: "Should fail.", categoryId: "does-not-exist", published: true })
    expect(badCat.ok).toBe(false)
  })

  it("keeps each company's content to itself", async () => {
    await addCat("hr", { name: "Mine" })
    const cat = (await cats("hr"))[0]
    const cross = await (await act()).removeCategoryAction(as("stranger").orgSlug, cat.id)
    expect(cross.ok).toBe(false)
    expect(await (await srv()).askUsCategories(as("stranger"))).toHaveLength(0)
  })
})
