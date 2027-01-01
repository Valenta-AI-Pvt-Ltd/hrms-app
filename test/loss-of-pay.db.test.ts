// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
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
const as = (k: string) => (session.actor = people[k])
const inOrg = () => ({ where: { orgId: org.id } })
// The second Monday of the month after next: every date used is in that one month
const start = (() => {
  const t = orgToday("Asia/Kolkata")
  const first = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 2, 1))
  return new Date(first.getTime() + (((8 - first.getUTCDay()) % 7) + 7) * DAY)
})()
const month = start.toISOString().slice(0, 7)
const day = (n: number) => new Date(start.getTime() + n * DAY).toISOString().slice(0, 10)
const apply = async (k: string, type: string, from: number, to = from) => {
  as(k)
  return (await import("@/server/actions/leave")).applyLeave({ orgSlug: org.slug, leaveTypeId: types[type], fromDate: day(from), toDate: day(to), reason: "Family work" })
}
const balance = (k: string, type: string) => db.leaveBalance.findFirstOrThrow({ where: { employeeId: people[k].employeeId, leaveTypeId: types[type], year: start.getUTCFullYear() } })
const report = async (k: string) => {
  as(k)
  return (await import("@/server/loss-of-pay")).lopReport(people[k], { month })
}

describe.skipIf(!enabled)("Loss of pay", () => {
  beforeAll(async () => {
    org = await db.organization.create({ data: { name: "loss-of-pay", slug: `vitest-lop-${stamp}` } })
    for (const [k, name, code, daysAllowed, isPaid, lopWhenShort] of [
      ["annual", "Annual Leave", "AL", 2, true, true],
      ["sick", "Sick Leave", "SL", 2, true, false],
      ["lop", "Loss of Pay", "LP", 0, false, false],
    ] as const)
      types[k] = (await db.leaveType.create({ data: { orgId: org.id, name, code, daysAllowed, isPaid, lopWhenShort } })).id
    const add = async (k: string, role: Role, manager?: string) => {
      const u = await db.user.create({ data: { orgId: org.id, email: `${k}-lop-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId: org.id, userId: u.id, employeeCode: `${k}-lop-${stamp}`, firstName: k, lastName: "Test", managerId: manager && people[manager].employeeId } })
      people[k] = { userId: u.id, orgId: org.id, orgSlug: org.slug, role, employeeId: e.id }
    }
    await add("hr", "HR_ADMIN")
    await add("mgr", "MANAGER")
    await add("emp", "EMPLOYEE", "mgr")
    await add("other", "EMPLOYEE")
  })
  beforeEach(async () => {
    for (const t of [db.notification, db.lopAdjustment, db.leaveRequest, db.leaveBalance, db.auditLog]) await (t as typeof db.notification).deleteMany(inOrg())
  })
  afterAll(async () => {
    for (const t of [db.notification, db.lopAdjustment, db.leaveRequest, db.leaveBalance, db.auditLog, db.leaveType]) await (t as typeof db.notification).deleteMany(inOrg())
    await db.employee.updateMany({ ...inOrg(), data: { managerId: null } })
    await db.employee.deleteMany(inOrg())
    await db.user.deleteMany(inOrg())
    await db.organization.delete({ where: { id: org.id } })
    await db.$disconnect()
  })

  it("books paid leave beyond the balance as loss of pay, and keeps it out of the balance", async () => {
    const r = await apply("emp", "annual", 0, 3)
    expect(r).toMatchObject({ ok: true, days: 4, lopDays: 2 })
    expect(await balance("emp", "annual")).toMatchObject({ pending: 2, used: 0 })
    const req = await db.leaveRequest.findFirstOrThrow({ where: { id: r.id } })
    expect(req.lopDays).toBe(2)

    as("mgr")
    expect(await (await import("@/server/actions/leave")).approveLeave({ orgSlug: org.slug, requestId: r.id! })).toMatchObject({ ok: true })
    expect(await balance("emp", "annual")).toMatchObject({ pending: 0, used: 2 })
    // The manager was told how much of it is loss of pay
    const told = await db.notification.findFirst({ where: { orgId: org.id, title: "Leave request" } })
    expect(told?.body).toMatch(/2 days of it loss of pay/)
  })

  it("still refuses a type that does not allow loss of pay, and gives the days back on cancel", async () => {
    expect((await apply("emp", "sick", 0, 3)).message).toMatch(/Insufficient balance. Available: 2 days/)
    const r = await apply("emp", "annual", 0, 2)
    expect(r).toMatchObject({ ok: true, lopDays: 1 })
    as("emp")
    expect(await (await import("@/server/actions/leave")).cancelLeave({ orgSlug: org.slug, requestId: r.id! })).toMatchObject({ ok: true })
    expect(await balance("emp", "annual")).toMatchObject({ pending: 0, used: 0 })
  })

  it("has no limit for unpaid leave, and the approver is not warned about the balance", async () => {
    expect(await apply("emp", "lop", 7, 9)).toMatchObject({ ok: true, days: 3, lopDays: 0 })
    // Unpaid leave takes nothing from its balance, even though it has one
    expect(await balance("emp", "lop")).toMatchObject({ pending: 0, used: 0 })
    expect(await apply("emp", "annual", 0, 3)).toMatchObject({ ok: true, lopDays: 2 })
    const { waitingRequests } = await import("@/server/leave-team")
    const rows = await waitingRequests(people.mgr, new Date())
    expect(rows).toHaveLength(2)
    for (const r of rows) expect(r.note ?? "").not.toMatch(/Not enough balance/)
    expect(rows.map((r) => r.days).sort()).toEqual(["3 days", "4 days, 2 days loss of pay"])
  })

  it("recomputes loss of pay on the other requests when one is rejected, then approved", async () => {
    const { approveLeave, rejectLeave } = await import("@/server/actions/leave")
    // The annual balance is 2 days and it allows loss of pay
    const a = await apply("emp", "annual", 0, 1) // 2 days, uses the whole balance
    expect(a).toMatchObject({ ok: true, days: 2, lopDays: 0 })
    const b = await apply("emp", "annual", 7, 8) // 2 more days, all beyond the balance
    expect(b).toMatchObject({ ok: true, days: 2, lopDays: 2 })
    expect(await balance("emp", "annual")).toMatchObject({ pending: 2, used: 0 })

    // Rejecting A frees the balance it held, so B is no longer loss of pay
    as("mgr")
    expect(await rejectLeave({ orgSlug: org.slug, requestId: a.id!, reason: "Not now" })).toMatchObject({ ok: true })
    expect((await db.leaveRequest.findFirstOrThrow({ where: { id: b.id! } })).lopDays).toBe(0)
    expect(await balance("emp", "annual")).toMatchObject({ pending: 2, used: 0 })

    // Approving B now takes the 2 days from the balance, with nothing lost
    expect(await approveLeave({ orgSlug: org.slug, requestId: b.id! })).toMatchObject({ ok: true })
    expect(await balance("emp", "annual")).toMatchObject({ pending: 0, used: 2 })
    expect((await db.leaveRequest.findFirstOrThrow({ where: { id: b.id! } })).lopDays).toBe(0)
  })

  it("adds up the month for payroll, and shows each person only what they may see", async () => {
    const a = await apply("emp", "annual", 0, 3)
    const b = await apply("emp", "lop", 7, 9)
    for (const id of [a.id!, b.id!]) await db.leaveRequest.update({ where: { id }, data: { status: "APPROVED" } })

    const hr = await report("hr")
    expect(hr.scope).toBe("all")
    const emp = hr.lines.find((l) => l.employeeId === people.emp.employeeId)!
    expect(emp).toMatchObject({ overBalance: 2, unpaidLeave: 3, absent: 0, lop: 5, tracked: false })
    expect(emp.paid).toBe(emp.days - 5)
    expect(hr.lines.map((l) => l.name)).toEqual(expect.arrayContaining(["hr Test", "mgr Test", "emp Test", "other Test"]))

    const mgr = await report("mgr")
    expect(mgr.scope).toBe("team")
    expect(mgr.lines.map((l) => l.name).sort()).toEqual(["emp Test", "mgr Test"])
    const own = await report("other")
    expect(own.scope).toBe("own")
    expect(own.lines.map((l) => l.name)).toEqual(["other Test"])

    as("emp")
    const { lopDetail } = await import("@/server/actions/loss-of-pay")
    const detail = await lopDetail(org.slug, people.emp.employeeId, month)
    expect(detail.ok && detail.days.map((d) => d.date)).toEqual([day(2), day(3), day(7), day(8), day(9)])
    as("other")
    expect(await lopDetail(org.slug, people.emp.employeeId, month)).toMatchObject({ ok: false, message: /cannot see/ })
  })

  it("lets HR add days or give them back, with a notice, and nobody else", async () => {
    const r = await apply("emp", "lop", 7, 8)
    await db.leaveRequest.update({ where: { id: r.id }, data: { status: "APPROVED" } })
    const { adjustLop, undoLopAdjustment } = await import("@/server/actions/loss-of-pay")
    const emp = people.emp.employeeId

    as("mgr")
    expect(await adjustLop(org.slug, { employeeId: emp, month, days: 1, reason: "Did not come" })).toMatchObject({ ok: false, message: /Only HR/ })
    as("hr")
    expect(await adjustLop(org.slug, { employeeId: people.hr.employeeId, month, days: 1, reason: "My own days" })).toMatchObject({ ok: false, message: /your own/ })
    expect(await adjustLop(org.slug, { employeeId: emp, month, days: 1, reason: "x" })).toMatchObject({ ok: false, message: /reason/ })
    expect(await adjustLop(org.slug, { employeeId: emp, month, days: 0.3, reason: "Did not come" })).toMatchObject({ ok: false })
    expect(await adjustLop(org.slug, { employeeId: emp, month, days: 1, reason: "Did not come on Friday" })).toMatchObject({ ok: true })
    expect((await report("hr")).lines.find((l) => l.employeeId === emp)).toMatchObject({ adjusted: 1, lop: 3 })
    const notice = await db.notification.findFirst({ where: { orgId: org.id, title: { contains: "loss of pay added" } } })
    expect(notice?.body).toBe("Reason: Did not come on Friday")
    expect(await db.auditLog.count({ where: { orgId: org.id, action: "loss_of_pay.adjusted" } })).toBe(1)

    as("hr")
    expect(await adjustLop(org.slug, { employeeId: emp, month, days: -4, reason: "Was on a client visit" })).toMatchObject({ ok: false, message: /at most/ })
    expect(await adjustLop(org.slug, { employeeId: emp, month, days: -2, reason: "Was on a client visit" })).toMatchObject({ ok: true })
    const after = (await report("hr")).lines.find((l) => l.employeeId === emp)!
    expect(after).toMatchObject({ adjusted: -1, lop: 1 })

    const first = await db.lopAdjustment.findFirstOrThrow({ where: { orgId: org.id, days: 1 } })
    as("mgr")
    expect(await undoLopAdjustment(org.slug, first.id)).toMatchObject({ ok: false })
    as("hr")
    expect(await undoLopAdjustment(org.slug, first.id)).toMatchObject({ ok: true })
    expect((await report("hr")).lines.find((l) => l.employeeId === emp)).toMatchObject({ adjusted: -2, lop: 0 })
  })
})
