// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => {
  class AuthError extends Error { name = "AuthError" }
  return {
    AuthError, isAuthError: (e: unknown) => e instanceof AuthError, isServiceError: () => false,
    requireActor: async (slug?: string, roles?: string[]) => {
      const a = session.actor as Actor | null
      if (!a || (slug && slug !== a.orgSlug) || (roles && !roles.includes(a.role))) throw new AuthError("Not allowed")
      return a
    },
  }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("@/lib/preferences", () => ({ getDisplay: async () => ({ day: (d: unknown) => String(d), on: (d: unknown) => String(d) }) }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const people: Record<string, Actor> = {}
async function add(k: string, orgId: string, orgSlug: string, role: Role) {
  const u = await db.user.create({ data: { orgId, email: `${k}-fl-${stamp}@example.test`, name: `${k} Test`, role, isActive: true } })
  const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", status: "ACTIVE" } })
  people[k] = { userId: u.id, orgId, orgSlug, role, employeeId: e.id }
}
const as = (k: string) => (session.actor = people[k]) as Actor
const srv = () => import("@/server/files")

describe.skipIf(!enabled)("Company file library", () => {
  beforeAll(async () => {
    const org = (n: string) => db.organization.create({ data: { name: n, slug: `${n}-${stamp}` } })
    const [a, b] = [await org("fl-a"), await org("fl-b")]
    await add("hr", a.id, a.slug, "HR_ADMIN")
    await add("emp", a.id, a.slug, "EMPLOYEE")
    await add("emp2", a.id, a.slug, "EMPLOYEE")
    await add("stranger", b.id, b.slug, "HR_ADMIN")
  }, 60000)

  beforeEach(async () => {
    const orgId = { in: [people.hr.orgId, people.stranger.orgId] }
    await db.fileAck.deleteMany({ where: { orgId } })
    await db.orgFile.deleteMany({ where: { orgId } })
    await db.fileFolder.deleteMany({ where: { orgId } })
  })
  afterAll(async () => { if (enabled) await db.$disconnect() })

  async function orgFolder(opts: Record<string, unknown> = {}) {
    return db.fileFolder.create({ data: { orgId: people.hr.orgId, name: "HR Policies", scope: "ORG", section: "Policies", visibility: "EVERYONE", uploader: "HR_ADMINS", createdById: people.hr.userId, ...opts } })
  }
  const addReqFile = (folderId: string, name = "Handbook.pdf") =>
    db.orgFile.create({ data: { orgId: people.hr.orgId, folderId, name, fileUrl: "local:x", contentType: "application/pdf", readRequired: true, uploadedByLabel: "HR team" } })

  it("only HR can create an Organisation folder", async () => {
    const m = await srv()
    await expect(m.createFolder(as("emp"), { name: "Nope", scope: "ORG" })).rejects.toThrow()
    const r = await m.createFolder(as("hr"), { name: "HR Policies", scope: "ORG", section: "Policies" })
    expect((await db.fileFolder.findUnique({ where: { id: r.id } }))?.scope).toBe("ORG")
  })

  it("anyone can create their own My folder", async () => {
    const m = await srv()
    const r = await m.createFolder(as("emp"), { name: "My notes", scope: "MY" })
    const f = await db.fileFolder.findUnique({ where: { id: r.id } })
    expect(f?.ownerId).toBe(people.emp.userId)
  })

  it("groups Organisation folders by section and marks pinned ones for Quick access", async () => {
    const m = await srv()
    await orgFolder({ pinned: true })
    await orgFolder({ name: "Holiday list", section: "Holidays" })
    const lib = await m.library(as("emp"), "ORG")
    expect(lib.quickAccess).toHaveLength(1)
    expect(lib.sections.map((s) => s.section)).toEqual(["Policies", "Holidays"])
  })

  it("keeps each company's folders separate", async () => {
    const m = await srv()
    await orgFolder()
    const mine = await m.library(as("hr"), "ORG")
    const theirs = await m.library(as("stranger"), "ORG")
    expect(mine.sections.flatMap((s) => s.folders)).toHaveLength(1)
    expect(theirs.sections.flatMap((s) => s.folders)).toHaveLength(0)
  })

  it("a private My folder is not visible to others", async () => {
    const m = await srv()
    await m.createFolder(as("emp"), { name: "Private", scope: "MY" })
    const other = await m.library(as("emp2"), "MY")
    expect(other.sections.flatMap((s) => s.folders)).toHaveLength(0)
  })

  it("an employee cannot upload to an HR-only-upload folder", async () => {
    const m = await srv()
    const f = await orgFolder()
    await expect(m.addFile(as("emp"), f.id, { name: "x.pdf", data: new Uint8Array([1]), contentType: "application/pdf" }, false)).rejects.toThrow()
  })

  it("a file cannot be moved into a folder the person cannot see, even if anyone may upload there", async () => {
    const m = await srv()
    const open = await orgFolder({ name: "Open", uploader: "EVERYONE" })
    const file = await db.orgFile.create({ data: { orgId: people.hr.orgId, folderId: open.id, name: "note.pdf", fileUrl: "local:x", contentType: "application/pdf", uploadedById: people.emp.userId, uploadedByLabel: "emp Test" } })
    // Anyone may upload here, but it is only visible to the Finance team, which emp is not on.
    const hidden = await orgFolder({ name: "Finance", visibility: "TEAM", team: "Finance", uploader: "EVERYONE" })
    await expect(m.moveFile(as("emp"), file.id, hidden.id)).rejects.toThrow()
    expect((await db.orgFile.findUnique({ where: { id: file.id } }))?.folderId).toBe(open.id) // stays put
  })

  it("acknowledgement percentage counts eligible employees, and acknowledging updates it", async () => {
    const m = await srv()
    const f = await orgFolder()
    const file = await addReqFile(f.id)
    // 3 active employees in org A (hr, emp, emp2)
    let view = await m.folderView(as("hr"), f.id)
    expect(view.files[0].percent).toBe(0)
    expect(view.eligibleCount).toBe(3)
    await m.acknowledgeFile(as("emp"), file.id)
    view = await m.folderView(as("hr"), f.id)
    expect(view.files[0].percent).toBe(33)
    expect(view.files[0].acks).toBe(1)
  })

  it("shows the signed-in person their own pending acknowledgement", async () => {
    const m = await srv()
    const f = await orgFolder()
    await addReqFile(f.id)
    const view = await m.folderView(as("emp"), f.id)
    expect(view.myPending).toHaveLength(1)
    const file = view.files[0]
    await m.acknowledgeFile(as("emp"), file.id)
    const after = await m.folderView(as("emp"), f.id)
    expect(after.myPending).toHaveLength(0)
  })

  it("the acknowledgement report lists every eligible person with a status", async () => {
    const m = await srv()
    const f = await orgFolder()
    const file = await addReqFile(f.id)
    await m.acknowledgeFile(as("emp"), file.id)
    const report = await m.ackReport(as("hr"), f.id)
    expect(report.head).toContain("Status")
    expect(report.rows).toHaveLength(3) // one row per eligible person for the one file
    expect(report.rows.filter((r) => r[3] === "Acknowledged")).toHaveLength(1)
    expect(report.rows.filter((r) => r[3] === "Pending")).toHaveLength(2)
  })

  it("an employee cannot get the acknowledgement report", async () => {
    const m = await srv()
    const f = await orgFolder()
    await expect(m.ackReport(as("emp"), f.id)).rejects.toThrow()
  })

  it("nobody else can remind about or report on someone's private My folder", async () => {
    const m = await srv()
    const { id } = await m.createFolder(as("emp"), { name: "My notes", scope: "MY" })
    await expect(m.remindToRead(as("emp2"), id)).rejects.toThrow()
    await expect(m.ackReport(as("emp2"), id)).rejects.toThrow()
    await expect(m.remindToRead(as("hr"), id)).rejects.toThrow() // not even HR
  })

  it("a blank rename is refused, not silently ignored", async () => {
    const m = await srv()
    const f = await orgFolder()
    await expect(m.updateFolder(as("hr"), f.id, { name: "   " })).rejects.toThrow()
    expect((await db.fileFolder.findUnique({ where: { id: f.id } }))?.name).toBe("HR Policies")
  })

  it("HR acknowledging does not count when they are not an eligible reader", async () => {
    const m = await srv()
    // A folder only the Managers+HR audience reads: plain employees are not eligible.
    const f = await orgFolder({ visibility: "MANAGERS" })
    const file = await addReqFile(f.id)
    await m.acknowledgeFile(as("emp"), file.id) // emp is not eligible → should not count
    const view = await m.folderView(as("hr"), f.id)
    expect(view.files[0].acks).toBe(0)
  })
})
