// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
// A Super Admin has no approver except their own reporting manager; without one, requests are approved at once.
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
let org = { id: "", slug: "" }
let casual = ""
const as = (k: string) => (session.actor = people[k])
const inOrg = () => ({ where: { orgId: org.id } })
// A Monday at least two weeks ahead, in this year
const monday = (() => {
  const t = orgToday("Asia/Kolkata").getTime() + 14 * DAY
  const d = new Date(t + ((8 - new Date(t).getUTCDay()) % 7) * DAY)
  return d.getUTCFullYear() === new Date(t).getUTCFullYear() ? d : new Date(Date.UTC(new Date(t).getUTCFullYear(), 0, 5))
})()
const day = (n: number) => new Date(monday.getTime() + n * DAY).toISOString().slice(0, 10)
const apply = async (k: string, from: number) => {
  as(k)
  return (await import("@/server/actions/leave")).applyLeave({ orgSlug: org.slug, leaveTypeId: casual, fromDate: day(from), toDate: day(from), reason: "Bank work" })
}
const mine = (k: string) => db.leaveRequest.findFirstOrThrow({ where: { employeeId: people[k].employeeId } })

describe.skipIf(!enabled)("A Super Admin's requests", () => {
  beforeAll(async () => {
    org = await db.organization.create({ data: { name: "super-approval", slug: `vitest-sa-${stamp}` } })
    casual = (await db.leaveType.create({ data: { orgId: org.id, name: "Casual Leave", code: "CL", daysAllowed: 12 } })).id
    const add = async (k: string, role: Role, manager?: string) => {
      const u = await db.user.create({ data: { orgId: org.id, email: `${k}-sa-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId: org.id, userId: u.id, employeeCode: `${k}-sa-${stamp}`, firstName: k, lastName: "Test", managerId: manager && people[manager].employeeId } })
      people[k] = { userId: u.id, orgId: org.id, orgSlug: org.slug, role, employeeId: e.id }
    }
    await add("top", "SUPER_ADMIN") // nobody above
    await add("boss", "MANAGER")
    await add("under", "SUPER_ADMIN", "boss") // a Super Admin with a reporting manager
    await add("hr", "HR_ADMIN")
    await add("emp", "EMPLOYEE", "boss")
  })
  beforeEach(async () => {
    for (const t of [db.notification, db.leaveRequest, db.leaveBalance, db.wfhRequest, db.timesheetEvent, db.timesheetEntry, db.timesheet, db.timeLog, db.auditLog])
      await (t as typeof db.notification).deleteMany(inOrg())
  })
  afterAll(async () => {
    for (const t of [db.notification, db.leaveRequest, db.leaveBalance, db.wfhRequest, db.timesheetEvent, db.timesheetEntry, db.timesheet, db.timeLog, db.auditLog, db.leaveType])
      await (t as typeof db.notification).deleteMany(inOrg())
    await db.employee.updateMany({ ...inOrg(), data: { managerId: null } })
    await db.employee.deleteMany(inOrg())
    await db.user.deleteMany(inOrg())
    await db.organization.delete({ where: { id: org.id } })
    await db.$disconnect()
  })

  it("approves leave at once when there is no reporting manager, and tells nobody", async () => {
    expect(await apply("top", 0)).toMatchObject({ ok: true, days: 1, approved: true })
    const r = await mine("top")
    expect([r.status, !!r.approvedAt]).toEqual(["AUTO_APPROVED", true])
    const b = await db.leaveBalance.findFirstOrThrow({ where: { employeeId: people.top.employeeId, leaveTypeId: casual } })
    expect([b.used, b.pending]).toEqual([1, 0])
    expect(await db.notification.count(inOrg())).toBe(0)
    const { applyHelp } = await import("@/server/leave-apply")
    expect((await applyHelp(people.top)).approver).toBe("Not needed")
  })

  it("sends leave only to the reporting manager: HR cannot decide it", async () => {
    expect(await apply("under", 0)).toMatchObject({ ok: true, approved: false })
    const r = await mine("under")
    expect(r.status).toBe("PENDING")
    const told = await db.notification.findMany(inOrg())
    expect(told.map((n) => n.userId)).toEqual([people.boss.userId])
    const { approveLeave } = await import("@/server/actions/leave")
    as("hr")
    expect((await approveLeave({ requestId: r.id, orgSlug: org.slug })).message).toMatch(/not waiting for you/)
    as("top")
    expect((await approveLeave({ requestId: r.id, orgSlug: org.slug })).message).toMatch(/not waiting for you/)
    as("boss")
    expect((await approveLeave({ requestId: r.id, orgSlug: org.slug })).ok).toBe(true)
  })

  it("goes to HR when the reporting manager leaves while the request waits, and HR is reminded", async () => {
    expect(await apply("under", 2)).toMatchObject({ ok: true, approved: false })
    const r = await mine("under")
    await db.user.update({ where: { id: people.boss.userId }, data: { isActive: false } })
    try {
      // Waiting longer than the reminder days: HR is reminded, as nobody else can act
      await db.leaveRequest.update({ where: { id: r.id }, data: { createdAt: new Date(Date.now() - 30 * DAY) } })
      const { approvalsFor, remindOverdue } = await import("@/server/approvals")
      const a = await approvalsFor(people.hr)
      expect(a.mine.leave.map((p) => p.id)).toEqual([r.id])
      expect(await remindOverdue(org.id, org.slug, a.routing, a.pending)).toBe(1)
      const reminded = await db.notification.findMany({ where: { orgId: org.id, title: "Requests waiting for you" } })
      expect(reminded.map((n) => n.userId).sort()).toEqual([people.hr.userId, people.top.userId, people.under.userId].sort())
      const { approveLeave } = await import("@/server/actions/leave")
      as("under")
      expect((await approveLeave({ requestId: r.id, orgSlug: org.slug })).message).toMatch(/own request/)
      as("hr")
      expect((await approveLeave({ requestId: r.id, orgSlug: org.slug })).ok).toBe(true)
    } finally {
      await db.user.update({ where: { id: people.boss.userId }, data: { isActive: true } })
    }
  })

  it("changes nothing for other people: HR can still decide an employee's leave", async () => {
    expect(await apply("emp", 1)).toMatchObject({ ok: true, approved: false })
    const { approveLeave } = await import("@/server/actions/leave")
    as("hr")
    expect((await approveLeave({ requestId: (await mine("emp")).id, orgSlug: org.slug })).ok).toBe(true)
  })

  it("approves work from home and a sent timesheet at once too", async () => {
    as("top")
    const { requestWfh } = await import("@/server/actions/leave-extra")
    expect(await requestWfh(org.slug, { from: day(3), to: day(3), reason: "Plumber at home" })).toMatchObject({ ok: true, message: expect.stringMatching(/approved/) })
    expect((await db.wfhRequest.findFirstOrThrow(inOrg())).status).toBe("APPROVED")

    const yesterday = new Date(orgToday("Asia/Kolkata").getTime() - DAY)
    await db.timeLog.create({ data: { orgId: org.id, employeeId: people.top.employeeId, date: yesterday, project: "Break", task: "Lunch", billable: false, startedAt: new Date(yesterday.getTime() + 7 * 3600000), minutes: 30 } })
    const { submitTimesheet } = await import("@/server/actions/timesheets")
    expect(await submitTimesheet(org.slug, yesterday.toISOString().slice(0, 10), "")).toMatchObject({ ok: true, message: expect.stringMatching(/approved/) })
    expect((await db.timesheet.findFirstOrThrow(inOrg())).status).toBe("approved")
    expect(await db.notification.count(inOrg())).toBe(0)
  })
})
