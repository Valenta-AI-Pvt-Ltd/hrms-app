// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { mkdtemp, readdir, rm } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import type { FormName } from "@/lib/related-forms"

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
    isAuthError: (e: unknown) => e instanceof AuthError,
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
async function add(k: string, orgId: string, orgSlug: string, role: Role) {
  const u = await db!.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role } })
  const e = await db!.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test" } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}

const TRIP = { to: "Pune", from: "Delhi", startDate: "2026-12-20", endDate: "2026-12-22", purpose: "SECRET client", cost: "900", currency: "INR" }
const EXPENSE = { title: "Hotel Pune", expenseDate: "2026-12-21", category: "Hotel", amount: "4200", currency: "INR" }
const ASSET = { assetName: "Laptop", agreementStartDate: "2026-12-01", status: "In use" }
const TRAINING = { title: "Security", status: "Planned" }

const actions = () => import("@/server/actions/related-forms")
const as = (k: string) => (session.actor = people[k])
const slug = (k: string) => people[k].orgSlug
async function save(who: string, about: string, form: FormName, values: Record<string, string>, entry?: { id: string; updatedAt: Date }) {
  as(who)
  const where = { employeeId: people[about].employeeId, form, id: entry?.id, version: entry?.updatedAt.toISOString() }
  return (await actions()).saveRelatedForm(slug(who), where, values)
}
const v = (e: { id: string; updatedAt: Date }) => ({ id: e.id, version: e.updatedAt.toISOString() })
async function approve(who: string, e: { id: string; updatedAt: Date }) {
  as(who)
  return (await actions()).approveRelatedForm(slug(who), v(e))
}
async function reject(who: string, e: { id: string; updatedAt: Date }, reason: string) {
  as(who)
  return (await actions()).rejectRelatedForm(slug(who), v(e), reason)
}
async function remove(who: string, e: { id: string; updatedAt: Date }) {
  as(who)
  return (await actions()).deleteRelatedForm(slug(who), v(e))
}
const all = () => db!.employeeForm.findMany({ where: { orgId: people.hr.orgId }, orderBy: { createdAt: "asc" } })
const only = async () => {
  const rows = await all()
  expect(rows.length).toBe(1)
  return rows[0]
}
const notices = (who: string) => db!.notification.findMany({ where: { userId: people[who].userId } })
async function attach(who: string, about: string, type: string, formId: string | null) {
  const { addDocument } = await import("@/server/documents")
  return addDocument(people[who], people[about].employeeId, type, { name: "a.pdf", data: Buffer.from("%PDF-1.7 x") }, formId)
}
const onDisk = async () => (await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => [])).filter((f) => f.isFile()).length

describe.skipIf(!enabled)("related forms", () => {
  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "hrms-forms-"))
    vi.stubEnv("DOCUMENT_STORAGE", "local")
    vi.stubEnv("DOCUMENT_LOCAL_DIR", folder)
    for (const o of ["one", "two"]) {
      const org = await db!.organization.create({ data: { name: o, slug: `vitest-forms-${o}-${stamp}` } })
      if (o === "one") {
        await add("hr", org.id, org.slug, "HR_ADMIN")
        await add("hr2", org.id, org.slug, "HR_MANAGER")
        await add("asha", org.id, org.slug, "EMPLOYEE")
        await add("ravi", org.id, org.slug, "EMPLOYEE")
        await add("boss", org.id, org.slug, "MANAGER")
      } else await add("otherhr", org.id, org.slug, "HR_ADMIN")
    }
    await db!.employee.update({ where: { id: people.asha.employeeId }, data: { managerId: people.boss.employeeId } })
  })
  beforeEach(async () => {
    const where = { orgId: people.hr.orgId }
    await db!.employeeDocument.deleteMany({ where })
    await db!.employeeForm.deleteMany({ where })
    await db!.auditLog.deleteMany({ where })
    await db!.notification.deleteMany({ where })
    await rm(folder, { recursive: true, force: true })
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    await rm(folder, { recursive: true, force: true })
    const orgs = await db!.organization.findMany({ where: { slug: { startsWith: "vitest-forms-", endsWith: String(stamp) } } })
    const where = { orgId: { in: orgs.map((o) => o.id) } }
    await db!.employeeDocument.deleteMany({ where })
    await db!.auditLog.deleteMany({ where })
    await db!.notification.deleteMany({ where })
    await db!.employee.deleteMany({ where })
    await db!.user.deleteMany({ where })
    await db!.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db!.$disconnect()
  })

  it("a travel request waits for HR, is approved, and then only HR changes it", async () => {
    expect(await save("asha", "asha", "travelRequest", TRIP)).toEqual({ ok: true, message: "Sent to HR for approval" })
    let e = await only()
    expect([e.status, e.number]).toEqual(["PENDING", 1])
    expect((await notices("hr")).length).toBe(1)
    expect((await notices("boss")).length).toBe(0)
    for (const who of ["asha", "ravi", "boss", "otherhr"]) expect((await approve(who, e)).ok, who).toBe(false)

    expect(await approve("hr", e)).toEqual({ ok: true, message: "Travel request TR-1 approved." })
    e = await only()
    expect([e.status, e.reviewedById]).toEqual(["APPROVED", people.hr.userId])
    expect((await notices("asha"))[0].title).toBe("Travel request TR-1 approved")
    expect((await approve("hr2", e)).ok).toBe(false)
    expect((await save("asha", "asha", "travelRequest", { ...TRIP, to: "Goa" }, e)).ok).toBe(false)
    expect((await remove("asha", e)).ok).toBe(false)
    expect(await save("hr", "asha", "travelRequest", { ...TRIP, to: "Goa" }, e)).toEqual({ ok: true, message: "Saved" })
    expect((await only()).status).toBe("APPROVED")

    const log = await db!.auditLog.findMany({ where: { orgId: people.hr.orgId }, orderBy: { createdAt: "asc" } })
    expect(log.map((l) => l.action)).toEqual(["form.added", "form.approved", "form.changed"])
    expect(JSON.stringify(log)).not.toMatch(/SECRET|Pune|Goa/)
  })

  it("a rejected request shows why, and goes back to HR when it is changed", async () => {
    await save("asha", "asha", "assetTakeHome", { assetName: "Monitor", issueDate: "2026-12-15", purpose: "Home office" })
    expect((await reject("hr", await only(), " ")).message).toBe("Write a short reason")
    expect((await reject("hr", await only(), "Not needed")).ok).toBe(true)
    let e = await only()
    expect([e.status, e.reason]).toEqual(["REJECTED", "Not needed"])
    await save("asha", "asha", "assetTakeHome", { assetName: "Monitor", issueDate: "2026-12-15", purpose: "Night shift" }, e)
    e = await only()
    expect([e.status, e.reason, e.reviewedById]).toEqual(["PENDING", null, null])
    expect((await remove("asha", e)).ok).toBe(true)
    expect(await all()).toEqual([])
  })

  it("HR cannot approve a version they have not seen; of two reviewers one wins", async () => {
    await save("asha", "asha", "travelRequest", TRIP)
    const seen = await only()
    await save("asha", "asha", "travelRequest", { ...TRIP, cost: "90000" }, seen)
    expect((await approve("hr", seen)).message).toMatch(/has changed/)
    const now = await only()
    const both = await Promise.all([approve("hr", now), reject("hr2", now, "Too much")])
    expect(both.filter((r) => r.ok).length).toBe(1)
    expect((await save("asha", "asha", "travelRequest", TRIP, seen)).ok).toBe(false)
  })

  it("assets, exit details and training: only HR fills in", async () => {
    const exit = { reason: "Studies", separationDate: "2026-12-31" }
    for (const [form, values] of [["asset", ASSET], ["training", TRAINING], ["exitDetails", exit]] as const) {
      for (const who of ["asha", "ravi", "boss", "otherhr"]) expect((await save(who, "asha", form, values)).ok, `${who} ${form}`).toBe(false)
      expect(await save("hr", "asha", form, values)).toEqual({ ok: true, message: "Saved" })
    }
    const rows = await all()
    expect(rows.map((r) => [r.status, r.number])).toEqual([[null, null], [null, 1], [null, null]])
    expect((await save("asha", "asha", "asset", { ...ASSET, status: "Returned" }, rows[0])).ok).toBe(false)
    expect((await remove("asha", rows[0])).ok).toBe(false)
    expect((await approve("hr", rows[0])).ok).toBe(false)
    expect((await notices("hr2")).length).toBe(0)
  })

  it("nobody adds for a colleague, and HR needs another HR person for their own request", async () => {
    for (const who of ["ravi", "boss", "otherhr"]) expect((await save(who, "asha", "travelRequest", TRIP)).ok, who).toBe(false)
    await save("hr", "asha", "travelRequest", TRIP)
    expect((await only()).status).toBe("APPROVED")
    await db!.employeeForm.deleteMany({ where: { orgId: people.hr.orgId } })

    expect((await save("hr", "hr", "travelRequest", TRIP)).message).toBe("Sent to HR for approval")
    expect((await approve("hr", await only())).message).toBe("You cannot decide on your own request")
    expect((await approve("hr2", await only())).ok).toBe(true)
    expect((await save("hr", "hr", "travelRequest", { ...TRIP, cost: "1" }, await only())).ok).toBe(false)
    expect((await remove("hr", await only())).ok).toBe(false)
  })

  it("an entry cannot be moved to another person or form", async () => {
    await save("asha", "asha", "travelRequest", TRIP)
    const e = await only()
    expect((await save("ravi", "ravi", "travelRequest", TRIP, e)).ok).toBe(false)
    expect((await save("asha", "asha", "travelExpense", EXPENSE, e)).ok).toBe(false)
    expect((await only()).employeeId).toBe(people.asha.employeeId)
  })

  it("gives every travel request its own number, also at the same moment", async () => {
    const done = await Promise.all(
      Array.from({ length: 6 }, async (_, i) => {
        const { saveEntry } = await import("@/server/related-forms")
        const who = people[i % 2 ? "asha" : "ravi"]
        return db!.$transaction((tx) => saveEntry(tx, who, { employeeId: who.employeeId, form: "travelRequest" }, TRIP), { maxWait: 20000, timeout: 20000 })
      })
    )
    expect(done.length).toBe(6)
    expect((await all()).map((r) => r.number).sort()).toEqual([1, 2, 3, 4, 5, 6])
  })

  it("an expense names only the person's own travel request, which then stays", async () => {
    await save("asha", "asha", "travelRequest", TRIP)
    expect((await save("ravi", "ravi", "travelExpense", { ...EXPENSE, travelId: "TR-1" })).ok).toBe(false)
    expect((await save("asha", "asha", "travelExpense", { ...EXPENSE, travelId: "TR-9" })).ok).toBe(false)
    expect((await save("asha", "asha", "travelExpense", { ...EXPENSE, travelId: "TR-1" })).ok).toBe(true)
    const [trip, expense] = await all()
    expect((await remove("asha", trip)).message).toMatch(/expense belongs/)
    expect((await remove("asha", expense)).ok).toBe(true)
    expect((await remove("asha", trip)).ok).toBe(true)
  })

  it("receipts: while it waits, seen by HR, and deleted with the expense", async () => {
    await save("asha", "asha", "travelExpense", EXPENSE)
    const e = await only()
    await attach("asha", "asha", "travel_receipt", e.id)
    expect((await approve("hr", e)).message).toMatch(/has changed/) // HR has not seen the receipt
    const { formRequestRows } = await import("@/server/related-forms")
    expect((await formRequestRows(people.hr))[0].files.length).toBe(1)
    expect(await formRequestRows(people.boss)).toEqual([])
    expect(await formRequestRows(people.otherhr)).toEqual([])

    await expect(attach("ravi", "asha", "travel_receipt", e.id)).rejects.toThrow()
    await expect(attach("ravi", "ravi", "travel_receipt", e.id)).rejects.toThrow() // somebody else's expense
    await expect(attach("asha", "asha", "travel_receipt", null)).rejects.toThrow()
    await expect(attach("asha", "asha", "id_proof", e.id)).rejects.toThrow()
    expect((await approve("hr", await only())).ok).toBe(true)
    await expect(attach("asha", "asha", "travel_receipt", e.id)).rejects.toThrow("no longer add")
    await attach("hr", "asha", "travel_receipt", e.id)
    expect(await onDisk()).toBe(2)
    expect((await remove("hr", await only())).ok).toBe(true)
    expect(await onDisk()).toBe(0)
    expect(await db!.employeeDocument.count({ where: { orgId: people.hr.orgId } })).toBe(0)
  })

  it("the agreement of an asset comes from HR; training documents from both", async () => {
    await save("hr", "asha", "asset", ASSET)
    const e = await only()
    await expect(attach("asha", "asha", "asset_agreement", e.id)).rejects.toThrow()
    await attach("hr", "asha", "asset_agreement", e.id)
    await attach("asha", "asha", "training_document", null)
    await attach("hr", "asha", "training_document", null)
    await expect(attach("boss", "asha", "training_document", null)).rejects.toThrow()
  })

  it("Home counts what the Approvals page lists", async () => {
    await save("asha", "asha", "travelRequest", TRIP)
    await save("hr", "ravi", "asset", ASSET)
    const { countFormRequests, formRequestRows } = await import("@/server/related-forms")
    expect(await countFormRequests(people.hr.orgId)).toBe(1)
    expect((await formRequestRows(people.hr)).length).toBe(1)
  })
})
