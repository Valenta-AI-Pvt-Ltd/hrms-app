// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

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
const DAY = 86400000
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const dep = iso(Date.now() + 10 * DAY)
const ret = iso(Date.now() + 14 * DAY)

const people: Record<string, Actor & { employeeId: string }> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role, boss?: string) {
  const u = await db.user.create({ data: { orgId, email: `${k}-travel-${stamp}@example.test`, name: `${k} Test`, role } })
  const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", managerId: boss ? people[boss].employeeId : null } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => (session.actor = people[k]) as Actor
const act = () => import("@/server/actions/travel")
const srv = () => import("@/server/travel")

const request = async (who: string, k: string, more: Record<string, unknown> = {}, id?: string) =>
  (await act()).saveTravelRequestAction(
    as(who).orgSlug,
    { employeeId: people[k].employeeId, fromCity: "Pune", toCity: "Dubai", departureDate: dep, returnDate: ret, purpose: "Workshop", billable: false, customerName: "", perDiem: null, visaAgreed: false, draft: false, ...more },
    id
  )
const expense = async (who: string, k: string, more: Record<string, unknown> = {}, id?: string) =>
  (await act()).saveTravelExpenseAction(
    as(who).orgSlug,
    { employeeId: people[k].employeeId, requestId: null, placeOfVisit: "Dubai", tripStartDate: dep, tripEndDate: ret, purpose: "Workshop", totalAmount: 1000, tickets: 600, lodging: 400, incidentals: 0, localConveyance: 0, misc: 0, draft: false, ...more },
    id
  )
const list = async (who: string, tab: "requests" | "expenses") => (await srv()).travelPage(as(who), tab as never, { status: [], q: "", from: "", to: "", page: 1, size: 100 } as never)
const reqRows = async (who: string) => (await list(who, "requests")).rows
const theRequests = async (k: string) => db.travelRequest.findMany({ where: { employeeId: people[k].employeeId }, orderBy: { createdAt: "asc" } })

describe.skipIf(!enabled)("Travel and reimbursement", () => {
  beforeAll(async () => {
    const org = (n: string) => db.organization.create({ data: { name: n, slug: `${n}-${stamp}` } })
    const [a, b] = [await org("travel-a"), await org("travel-b")]
    await add("hr", a.id, a.slug, "HR_ADMIN")
    await add("boss", a.id, a.slug, "MANAGER")
    await add("asha", a.id, a.slug, "EMPLOYEE", "boss")
    await add("ravi", a.id, a.slug, "EMPLOYEE")
    await add("stranger", b.id, b.slug, "HR_ADMIN")
  }, 60000)
  beforeEach(async () => {
    const orgId = { in: [people.hr.orgId, people.stranger.orgId] }
    await db.travelExpense.deleteMany({ where: { orgId } })
    await db.travelRequest.deleteMany({ where: { orgId } })
    await db.travelAccess.deleteMany({ where: { orgId } })
  })
  afterAll(async () => {
    if (enabled) await db.$disconnect()
  })

  it("an employee's submitted request waits for approval and gets a number", async () => {
    const r = await request("asha", "asha")
    expect(r.ok).toBe(true)
    const [row] = await theRequests("asha")
    expect(row.status).toBe("PENDING")
    expect(row.number).toBe(1)
  })

  it("a draft is not numbered and is hidden from others, but the owner sees it", async () => {
    await request("asha", "asha", { draft: true })
    const [row] = await theRequests("asha")
    expect(row.status).toBe("DRAFT")
    expect(row.number).toBeNull()
    expect((await reqRows("asha")).some((x) => x.id === row.id)).toBe(true) // owner sees own draft
    expect((await reqRows("boss")).some((x) => x.id === row.id)).toBe(false) // the manager does not
    expect((await reqRows("hr")).some((x) => x.id === row.id)).toBe(false) // nor does HR
  })

  it("numbers count up per workspace and skip drafts", async () => {
    await request("asha", "asha") // TR-1
    await request("asha", "asha", { draft: true }) // no number
    await request("ravi", "ravi") // TR-2
    const nums = (await theRequests("asha")).map((r) => r.number)
    expect(nums.filter((n) => n !== null)).toEqual([1]) // one numbered
    expect(nums.filter((n) => n === null)).toHaveLength(1) // one draft, unnumbered
    expect((await theRequests("ravi"))[0].number).toBe(2)
  })

  it("only the right people see a request: HR all, the manager the team, an employee only their own", async () => {
    await request("asha", "asha")
    expect((await reqRows("hr")).length).toBe(1)
    expect((await reqRows("boss")).length).toBe(1) // asha reports to boss
    expect((await reqRows("ravi")).length).toBe(0) // ravi is unrelated
    expect((await reqRows("asha")).length).toBe(1)
  })

  it("HR approves a waiting request; a random employee cannot", async () => {
    await request("asha", "asha")
    const id = (await theRequests("asha"))[0].id
    const no = await (await act()).decideTravelRequestAction(as("ravi").orgSlug, id, "approve", "")
    expect(no.ok).toBe(false)
    const yes = await (await act()).decideTravelRequestAction(as("hr").orgSlug, id, "approve", "")
    expect(yes.ok).toBe(true)
    expect((await theRequests("asha"))[0].status).toBe("APPROVED")
  })

  it("an expense can link only to an approved request of the same person", async () => {
    await request("asha", "asha")
    const ashaReq = (await theRequests("asha"))[0]
    await (await act()).decideTravelRequestAction(as("hr").orgSlug, ashaReq.id, "approve", "")
    await request("ravi", "ravi")
    const raviReq = (await theRequests("ravi"))[0]
    await (await act()).decideTravelRequestAction(as("hr").orgSlug, raviReq.id, "approve", "")

    const wrong = await expense("asha", "asha", { requestId: raviReq.id }) // someone else's request
    expect(wrong.ok).toBe(false)
    const ok = await expense("asha", "asha", { requestId: ashaReq.id })
    expect(ok.ok).toBe(true)
    expect((await db.travelExpense.findFirst({ where: { employeeId: people.asha.employeeId } }))?.requestId).toBe(ashaReq.id)
  })

  it("the total must match the parts", async () => {
    const bad = await expense("asha", "asha", { totalAmount: 900, tickets: 600, lodging: 400 })
    expect(bad.ok).toBe(false)
    expect(bad.message).toMatch(/does not match/)
  })

  it("the owner can cancel a waiting request; a sent request cannot be edited by a non-HR user", async () => {
    await request("asha", "asha")
    const id = (await theRequests("asha"))[0].id
    const cancelled = await (await act()).decideTravelRequestAction(as("asha").orgSlug, id, "cancel", "")
    expect(cancelled.ok).toBe(true)
    expect((await theRequests("asha"))[0].status).toBe("CANCELLED")

    await request("asha", "asha") // a fresh PENDING one
    const live = (await theRequests("asha")).find((r) => r.status === "PENDING")!
    const edit = await request("asha", "asha", { toCity: "Berlin" }, live.id) // non-HR editing a sent request
    expect(edit.ok).toBe(false)
  })

  it("each workspace sees only its own travel", async () => {
    await request("asha", "asha")
    expect((await reqRows("stranger")).length).toBe(0)
    const id = (await theRequests("asha"))[0].id
    const cross = await (await act()).decideTravelRequestAction(as("stranger").orgSlug, id, "approve", "")
    expect(cross.ok).toBe(false)
  })

  it("rejecting keeps the reason for the employee", async () => {
    await request("asha", "asha")
    const id = (await theRequests("asha"))[0].id
    await (await act()).decideTravelRequestAction(as("hr").orgSlug, id, "reject", "Trip postponed")
    const row = (await theRequests("asha"))[0]
    expect(row.status).toBe("REJECTED")
    expect(row.rejectionNote).toBe("Trip postponed")
  })

  const theExpenses = async (k: string) => db.travelExpense.findMany({ where: { employeeId: people[k].employeeId }, orderBy: { createdAt: "asc" } })

  it("Finance marks an approved claim as paid; it cannot be paid before approval", async () => {
    await expense("asha", "asha")
    const id = (await theExpenses("asha"))[0].id

    const early = await (await act()).markPaidExpenseAction(as("hr").orgSlug, id)
    expect(early.ok).toBe(false) // still pending

    await (await act()).decideTravelExpenseAction(as("boss").orgSlug, id, "approve", "")
    expect((await theExpenses("asha"))[0].status).toBe("APPROVED")

    const paid = await (await act()).markPaidExpenseAction(as("hr").orgSlug, id)
    expect(paid.ok).toBe(true)
    const row = (await theExpenses("asha"))[0]
    expect(row.status).toBe("PAID")
    expect(row.paidAt).not.toBeNull()
    expect(row.paidById).toBe(people.hr.userId)
  })

  it("only Finance can mark a claim as paid, not the manager or the employee", async () => {
    await expense("asha", "asha")
    const id = (await theExpenses("asha"))[0].id
    await (await act()).decideTravelExpenseAction(as("boss").orgSlug, id, "approve", "")

    expect((await (await act()).markPaidExpenseAction(as("boss").orgSlug, id)).ok).toBe(false) // manager
    expect((await (await act()).markPaidExpenseAction(as("asha").orgSlug, id)).ok).toBe(false) // employee
    expect((await theExpenses("asha"))[0].status).toBe("APPROVED") // unchanged
  })

  it("a paid claim shows the right labels per tab and counts in the figures", async () => {
    await expense("asha", "asha")
    const id = (await theExpenses("asha"))[0].id
    await (await act()).decideTravelExpenseAction(as("boss").orgSlug, id, "approve", "")
    await (await act()).markPaidExpenseAction(as("hr").orgSlug, id)

    const page = await list("hr", "expenses")
    const row = page.rows.find((r) => r.id === id)!
    expect(row.statusText).toBe("Paid")
    expect((page as { figures: { paid: number } }).figures.paid).toBe(1)
  })

  it("HR cannot approve or pay their own records, the same way nobody approves their own leave", async () => {
    await request("hr", "hr")
    const id = (await theRequests("hr"))[0].id
    const self = await (await act()).decideTravelRequestAction(as("hr").orgSlug, id, "approve", "")
    expect(self.ok).toBe(false) // an HR admin is not exempt from the own-request rule
    expect((await theRequests("hr"))[0].status).toBe("PENDING")
  })

  it("a Finance admin cannot pay their own claim", async () => {
    await expense("hr", "hr")
    const id = (await theExpenses("hr"))[0].id
    // Put it in the paid-ready state directly, since only another Finance admin could approve it.
    await db.travelExpense.update({ where: { id }, data: { status: "APPROVED", approverId: people.boss.userId, approvedAt: new Date() } })
    const self = await (await act()).markPaidExpenseAction(as("hr").orgSlug, id)
    expect(self.ok).toBe(false)
    expect((await theExpenses("hr"))[0].status).toBe("APPROVED") // unchanged
  })

  it("cancelling a never-sent draft deletes it, so there is no numberless cancelled row", async () => {
    await request("asha", "asha", { draft: true })
    const draft = (await theRequests("asha"))[0]
    expect(draft.number).toBeNull()
    const out = await (await act()).decideTravelRequestAction(as("asha").orgSlug, draft.id, "cancel", "")
    expect(out.ok).toBe(true)
    expect(await db.travelRequest.findUnique({ where: { id: draft.id } })).toBeNull() // gone, not CANCELLED
  })

  it("one approved request cannot be claimed on two live expenses", async () => {
    await request("asha", "asha")
    const req = (await theRequests("asha"))[0]
    await (await act()).decideTravelRequestAction(as("hr").orgSlug, req.id, "approve", "")
    const first = await expense("asha", "asha", { requestId: req.id })
    expect(first.ok).toBe(true)
    const second = await expense("asha", "asha", { requestId: req.id })
    expect(second.ok).toBe(false) // already claimed on the first expense
  })

  it("permissions: HR reads the matrix as a reference, and its defaults match how approvals work", async () => {
    const rows = await (await srv()).getTravelAccess(as("hr"))
    expect(rows.length).toBeGreaterThan(0)
    const approve = rows.find((r) => r.action === "Approve or reject")!
    expect(approve.cells.employee.on).toBe(false)
    expect(approve.cells.hr_admin.on).toBe(true)
    const pay = rows.find((r) => r.action === "Mark a claim as paid")!
    expect(pay.cells.finance_admin.on).toBe(true)
  })

  it("permissions: an employee cannot read the matrix", async () => {
    await expect((await srv()).getTravelAccess(as("asha"))).rejects.toThrow()
  })
})
