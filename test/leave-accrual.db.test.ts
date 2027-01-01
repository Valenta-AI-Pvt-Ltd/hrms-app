// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PrismaClient } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { orgToday } from "@/lib/dates"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => ({ requireActor: async () => session.actor }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const slug = `vitest-accrual-${stamp}`
let orgId = ""
let emp = ""
let joiner = ""
const t: Record<string, string> = {}

describe.skipIf(!enabled)("Leave given every month and every 6 months", () => {
  beforeAll(async () => {
    orgId = (await db.organization.create({ data: { name: "Accrual", slug } })).id
    const make = async (k: string, joinDate: Date) => {
      const u = await db.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, role: "EMPLOYEE" } })
      const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", joinDate } })
      return { u, e }
    }
    const a = await make("emp", new Date("2024-04-01"))
    emp = a.e.id
    session.actor = { userId: a.u.id, orgId, orgSlug: slug, role: "EMPLOYEE", employeeId: emp } satisfies Actor
    joiner = (await make("new", new Date(Date.UTC(new Date().getUTCFullYear() + 1, 7, 20)))).e.id
    t.AL = (await db.leaveType.create({ data: { orgId, name: "Annual Leave", code: "AL", daysAllowed: 18, accrual: "HALF_YEARLY", lapseEachPeriod: true } })).id
    t.SL = (await db.leaveType.create({ data: { orgId, name: "Sick Leave", code: "SL", daysAllowed: 12, accrual: "MONTHLY" } })).id
    t.CL = (await db.leaveType.create({ data: { orgId, name: "Casual", code: "CL", daysAllowed: 6 } })).id
  })

  afterAll(async () => {
    for (const m of [db.leaveRequest, db.leaveBalance, db.leaveType, db.employee, db.user]) await (m as typeof db.leaveType).deleteMany({ where: { orgId } })
    await db.organization.delete({ where: { id: orgId } })
    await db.$disconnect()
  })

  const balance = async (employeeId: string, leaveTypeId: string, year: number) => {
    const { ensureBalances } = await import("@/lib/leave-balances")
    await ensureBalances(db, orgId, [employeeId], year)
    return db.leaveBalance.findFirstOrThrow({ where: { employeeId, leaveTypeId, year } })
  }

  it("gives sick leave month by month and annual leave by half, with yearly types unchanged", async () => {
    const today = orgToday("Asia/Kolkata")
    const year = today.getUTCFullYear()
    const month = today.getUTCMonth() // 0 = January
    expect((await balance(emp, t.SL, year)).allocated).toBe(month + 1)
    expect((await balance(emp, t.AL, year)).allocated).toBe(9) // nothing used in the January half
    expect((await balance(emp, t.CL, year)).allocated).toBe(6)
    // A past year has everything that was given; a year to come has its first part, so January can be booked
    expect((await balance(emp, t.SL, year - 1)).allocated).toBe(12)
    expect((await balance(emp, t.SL, year + 1)).allocated).toBe(1)
    expect((await balance(emp, t.AL, year + 1)).allocated).toBe(9)
    expect((await balance(emp, t.CL, year + 1)).allocated).toBe(6)
  })

  it("keeps the January half's used days on the row and ends the rest on 30 June", async () => {
    const today = orgToday("Asia/Kolkata")
    const year = today.getUTCFullYear()
    const firstHalfOver = today.getUTCMonth() >= 6
    await db.leaveRequest.create({
      data: { orgId, employeeId: emp, leaveTypeId: t.AL, fromDate: new Date(Date.UTC(year, 1, 2)), toDate: new Date(Date.UTC(year, 1, 5)), days: 4, status: "APPROVED" },
    })
    // In the second half: 9 new + the 4 used. Before 1 July only the first half's 9 exist.
    expect((await balance(emp, t.AL, year)).allocated).toBe(firstHalfOver ? 13 : 9)
    // A request that is rejected stops counting
    await db.leaveRequest.updateMany({ where: { orgId, leaveTypeId: t.AL }, data: { status: "REJECTED" } })
    expect((await balance(emp, t.AL, year)).allocated).toBe(9)
  })

  it("refuses one annual leave request across 30 June and 1 July", async () => {
    const { applyLeave } = await import("@/server/actions/leave")
    const year = orgToday("Asia/Kolkata").getUTCFullYear() + 1
    const r = await applyLeave({ orgSlug: slug, leaveTypeId: t.AL, fromDate: `${year}-06-29`, toDate: `${year}-07-02`, reason: "Trip" })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/30 June/)
  })

  it("gives nothing for a year before the person joins", async () => {
    const year = orgToday("Asia/Kolkata").getUTCFullYear()
    expect((await balance(joiner, t.SL, year)).allocated).toBe(0)
    expect((await balance(joiner, t.AL, year)).allocated).toBe(0)
  })

  it("checks used days before a type is given in parts, and gives the whole year back when it goes back to once a year", async () => {
    const { updateLeaveType } = await import("@/server/actions/leave-types")
    const year = orgToday("Asia/Kolkata").getUTCFullYear()
    const hr = await db.user.create({ data: { orgId, email: `hr-${stamp}@example.test`, role: "SUPER_ADMIN" } })
    const before = session.actor
    session.actor = { userId: hr.id, orgId, orgSlug: slug, role: "SUPER_ADMIN", employeeId: null } satisfies Actor
    const input = (accrual: string, lapse = false) => ({ name: "Earned", code: "EL", daysAllowed: 24, isPaid: true, carryForward: false, maxCarry: null, accrual, lapseEachPeriod: lapse }) as never
    try {
      const el = await db.leaveType.create({ data: { orgId, name: "Earned", code: "EL", daysAllowed: 24 } })
      await balance(emp, el.id, year)
      await db.leaveBalance.updateMany({ where: { employeeId: emp, leaveTypeId: el.id, year }, data: { used: 20 } })

      // 20 days used, but every 6 months with a lapse gives at most 12 without first-half leave: refused, nothing changes
      const refused = await updateLeaveType(slug, el.id, input("HALF_YEARLY", true), false)
      expect(refused.ok).toBe(false)
      expect(refused.message).toMatch(/emp Test/)
      expect((await db.leaveType.findUniqueOrThrow({ where: { id: el.id } })).accrual).toBe("YEARLY")
      expect((await balance(emp, el.id, year)).allocated).toBe(24)

      // Nothing used: the switch goes ahead and the row holds a part of the year
      await db.leaveBalance.updateMany({ where: { employeeId: emp, leaveTypeId: el.id, year }, data: { used: 0 } })
      expect((await updateLeaveType(slug, el.id, input("HALF_YEARLY", true), false)).ok).toBe(true)
      expect((await balance(emp, el.id, year)).allocated).toBe(12)

      // Back to once a year: the whole 24 again, without ticking "apply to existing"
      expect((await updateLeaveType(slug, el.id, input("YEARLY"), false)).ok).toBe(true)
      expect((await balance(emp, el.id, year)).allocated).toBe(24)
    } finally {
      session.actor = before
      await db.auditLog.deleteMany({ where: { orgId } }).catch(() => {})
      await db.leaveBalance.deleteMany({ where: { orgId, leaveType: { code: "EL" } } })
      await db.leaveType.deleteMany({ where: { orgId, code: "EL" } })
      await db.user.delete({ where: { id: hr.id } })
    }
  })
})
