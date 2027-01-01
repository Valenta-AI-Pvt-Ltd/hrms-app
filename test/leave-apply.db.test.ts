// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { mkdtemp, rm } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { orgToday } from "@/lib/dates"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => ({ requireActor: async () => session.actor, isAuthError: () => false }))
vi.mock("@/lib/preferences", async () => {
  const { makeDisplay } = await import("@/lib/display")
  return { getDisplay: async () => makeDisplay({ timeZone: "Asia/Kolkata", dateFormat: "d MMM yyyy" } as never) }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const DAY = 86400000
const people: Record<string, Actor & { employeeId: string }> = {}
const types: Record<string, string> = {}
let org = { id: "", slug: "" }
let folder = ""
const as = (k: string) => (session.actor = people[k])
const inOrg = () => ({ where: { orgId: org.id } })
// A Monday and the days after it, at least two weeks ahead, so they are working days in this year
const monday = (() => {
  const t = orgToday("Asia/Kolkata").getTime() + 14 * DAY
  const d = new Date(t + ((8 - new Date(t).getUTCDay()) % 7) * DAY)
  return d.getUTCFullYear() === new Date(t).getUTCFullYear() ? d : new Date(Date.UTC(new Date(t).getUTCFullYear(), 0, 5))
})()
const day = (n: number) => new Date(monday.getTime() + n * DAY).toISOString().slice(0, 10)
const apply = async (k: string, type: string, from: number, to = from, more: object = {}) => {
  as(k)
  return (await import("@/server/actions/leave")).applyLeave({ orgSlug: org.slug, leaveTypeId: types[type], fromDate: day(from), toDate: day(to), ...more })
}
const PDF = { name: "note.pdf", data: new TextEncoder().encode("%PDF-1.7 doctor") }

describe.skipIf(!enabled)("Applying for leave", () => {
  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "hrms-leave-"))
    process.env.DOCUMENT_STORAGE = "local"
    process.env.DOCUMENT_LOCAL_DIR = folder
    org = await db.organization.create({ data: { name: "leave-apply", slug: `vitest-la-${stamp}` } })
    for (const [k, name, code] of [["sick", "Sick Leave", "SL"], ["annual", "Annual Leave", "AL"], ["unpaid", "Leave without pay", "LWP"], ["bereavement", "Bereavement leave", "BRV"]])
      types[k] = (await db.leaveType.create({ data: { orgId: org.id, name, code, daysAllowed: 12 } })).id
    const add = async (k: string, role: Role, manager?: string) => {
      const u = await db.user.create({ data: { orgId: org.id, email: `${k}-la-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId: org.id, userId: u.id, employeeCode: `${k}-la-${stamp}`, firstName: k, lastName: "Test", managerId: manager && people[manager].employeeId } })
      people[k] = { userId: u.id, orgId: org.id, orgSlug: org.slug, role, employeeId: e.id }
    }
    await add("hr", "HR_ADMIN")
    await add("mgr", "MANAGER")
    await add("emp", "EMPLOYEE", "mgr")
    await add("mate", "EMPLOYEE", "mgr")
    await add("far", "MANAGER")
  })
  beforeEach(async () => {
    for (const t of [db.notification, db.leaveRequest, db.leaveBalance, db.leaveDraft, db.auditLog]) await (t as typeof db.notification).deleteMany(inOrg())
  })
  afterAll(async () => {
    for (const t of [db.notification, db.leaveRequest, db.leaveBalance, db.leaveDraft, db.auditLog, db.leaveType]) await (t as typeof db.notification).deleteMany(inOrg())
    await db.employee.updateMany({ ...inOrg(), data: { managerId: null } })
    await db.employee.deleteMany(inOrg())
    await db.user.deleteMany(inOrg())
    await db.organization.delete({ where: { id: org.id } })
    await db.$disconnect()
    await rm(folder, { recursive: true, force: true })
  })

  it("counts half days, and lets two halves of one day go together", async () => {
    expect(await apply("emp", "annual", 0, 2, { fromHalf: "second", toHalf: "first" })).toMatchObject({ ok: true, days: 2 })
    expect(await apply("emp", "unpaid", 2, 2, { fromHalf: "second", reason: "Bank work" })).toMatchObject({ ok: true, days: 0.5 })
    expect((await apply("emp", "unpaid", 2, 2, { fromHalf: "first", reason: "Bank work" })).message).toMatch(/already have leave/)
    expect((await apply("emp", "annual", 3, 4, { fromHalf: "first" })).message).toMatch(/second half only/)
    const rows = await db.leaveRequest.findMany({ where: { employeeId: people.emp.employeeId }, orderBy: { createdAt: "asc" } })
    expect(rows.map((r) => [r.days, r.fromHalf, r.toHalf, r.isHalfDay])).toEqual([[2, "second", "first", false], [0.5, "second", null, true]])
    expect((await db.leaveBalance.findFirstOrThrow({ where: { employeeId: people.emp.employeeId, leaveTypeId: types.annual } })).pending).toBe(2)
  })

  it("asks each kind of leave for its own fields", async () => {
    expect((await apply("emp", "unpaid", 0)).message).toMatch(/reason for leave without pay/)
    expect((await apply("emp", "bereavement", 0)).message).toMatch(/relation/)
    expect((await apply("emp", "bereavement", 0, 0, { fromHalf: "first", details: { relation: "Parent" } })).message).toMatch(/full days only/)
    expect((await apply("emp", "annual", 0, 0, { details: { handover: people.far.employeeId, contact: "+91 98765 43210" } })).ok).toBe(true)
    expect((await apply("emp", "annual", 1, 1, { details: { handover: "nobody" } })).message).toMatch(/from the list/)
    const r = await db.leaveRequest.findFirstOrThrow({ where: { employeeId: people.emp.employeeId } })
    expect(r.details).toEqual({ handover: "far Test", contact: "+91 98765 43210" })
    const { waitingRequests } = await import("@/server/leave-team")
    const [row] = await waitingRequests(people.mgr, orgToday("Asia/Kolkata"))
    expect(row.lines).toEqual(["Covers the work: far Test", "Phone while you are away: +91 98765 43210"])
  })

  it("keeps a certificate that only the person, the approver and HR can open", async () => {
    const { id } = await apply("emp", "sick", 0, 1)
    const { addCertificate, openCertificate } = await import("@/server/leave-apply")
    const { waitingRequests } = await import("@/server/leave-team")
    expect((await waitingRequests(people.mgr, orgToday("Asia/Kolkata")))[0].certificate).toMatchObject({ missing: true, required: true })
    await expect(addCertificate(people.mate, id!, PDF)).rejects.toThrow(/not found/)
    await expect(addCertificate(people.emp, id!, { name: "virus.pdf", data: new TextEncoder().encode("MZ") })).rejects.toThrow(/PDF, JPG or PNG/)
    await addCertificate(people.emp, id!, PDF)
    expect(await db.notification.count({ where: { userId: people.mgr.userId, title: "Certificate added" } })).toBe(1)
    for (const k of ["emp", "mgr", "hr"]) expect(await openCertificate(people[k], id!), k).not.toBeNull()
    for (const k of ["mate", "far"]) expect(await openCertificate(people[k], id!), k).toBeNull()
    expect((await waitingRequests(people.mgr, orgToday("Asia/Kolkata")))[0].certificate).toMatchObject({ name: "note.pdf" })
    // Once decided, a file that is there cannot be swapped
    as("mgr")
    expect((await (await import("@/server/actions/leave")).approveLeave({ requestId: id!, orgSlug: org.slug })).ok).toBe(true)
    await expect(addCertificate(people.emp, id!, PDF)).rejects.toThrow(/already has/)
    expect(await openCertificate(people.mgr, id!)).not.toBeNull() // the one who approved it
    expect(await db.auditLog.count({ where: { orgId: org.id, action: "leave.file_opened" } })).toBe(4)
  })

  it("lets several people apply at the same moment", async () => {
    const { applyLeave } = await import("@/server/actions/leave")
    const send = (k: string) => {
      as(k) // read by applyLeave before its first wait
      return applyLeave({ orgSlug: org.slug, leaveTypeId: types.earned, fromDate: day(14), toDate: day(14) })
    }
    const sent = await Promise.all(["emp", "mate", "mgr", "far", "hr"].map(send))
    expect(sent.map((r) => r.message ?? "ok")).toEqual(["ok", "ok", "ok", "ok", "ok"])
    expect(await db.leaveRequest.count(inOrg())).toBe(5)
  })

  it("keeps one draft per person and drops it when the request is sent", async () => {
    as("emp")
    const a = await import("@/server/actions/leave")
    expect((await a.saveLeaveDraft(org.slug, { leaveTypeId: types.annual, fromDate: day(0), reason: "Trip" })).ok).toBe(true)
    expect((await a.saveLeaveDraft(org.slug, { leaveTypeId: types.annual, fromDate: day(1), reason: "Trip" })).ok).toBe(true)
    expect((await db.leaveDraft.findMany(inOrg())).map((d) => (d.data as { fromDate: string }).fromDate)).toEqual([day(1)])
    await apply("emp", "annual", 1)
    expect(await db.leaveDraft.count(inOrg())).toBe(0)
  })
})
