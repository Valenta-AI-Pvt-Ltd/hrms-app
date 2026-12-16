// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => ({ requireActor: async () => session.actor }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const DAY = 86400000
const people: Record<string, Actor & { employeeId: string }> = {}
let orgId = ""
const slug = `vitest-att-${stamp}`
const act = () => import("@/server/actions/attendance")
const mine = async (k: string, asked = {}) => (await (await import("@/server/attendance")).myAttendance(people[k], asked))!

describe.skipIf(!enabled)("Attendance", () => {
  beforeAll(async () => {
    orgId = (await db.organization.create({ data: { name: "Att", slug } })).id
    for (const k of ["emp", "far"]) {
      const u = await db.user.create({ data: { orgId, email: `${k}-att-${stamp}@example.test`, name: k, role: "EMPLOYEE" } })
      const e = await db.employee.create({ data: { orgId, userId: u.id, employeeCode: `${k}-att-${stamp}`, firstName: k, lastName: "Test", shiftTimings: "9:30 AM To 6:30 PM" } })
      people[k] = { userId: u.id, orgId, orgSlug: slug, role: "EMPLOYEE", employeeId: e.id }
    }
  })
  beforeEach(async () => {
    session.actor = people.emp
    for (const t of [db.attendanceRecord, db.leaveRequest, db.leaveType, db.holiday]) await (t as typeof db.holiday).deleteMany({ where: { orgId } })
  })
  afterAll(async () => {
    for (const t of [db.attendanceRecord, db.leaveRequest, db.leaveType, db.holiday, db.employee, db.user]) await (t as typeof db.holiday).deleteMany({ where: { orgId } })
    await db.organization.delete({ where: { id: orgId } })
    await db.$disconnect()
  })

  it("checks out once, with a note", async () => {
    const a = await act()
    expect((await a.checkOut(slug)).ok).toBe(false)
    await a.checkIn(slug, "wfh")
    expect((await mine("emp")).today).toMatchObject({ state: "in_progress", payable: null, home: true })
    expect((await a.checkOut(slug, "x".repeat(201))).message).toMatch(/200/)
    const both = await Promise.all([a.checkOut(slug, " Done for today "), a.checkOut(slug, "Second")])
    expect(both.filter((r) => r.ok).length).toBe(1)
    const { today } = await mine("emp")
    expect(today).toMatchObject({ state: "present", payable: 1 })
    expect(["Done for today", "Second"]).toContain(today.note)
    expect((await mine("far")).today.checkIn).toBeNull()
  })

  it("shows leave by name, a holiday and weekends of a coming week", async () => {
    const { todayIso } = await mine("emp")
    const { weekOf } = await import("@/lib/attendance")
    const week = weekOf(todayIso, 1)
    const at = (n: number) => new Date(Date.parse(week.from) + n * DAY)
    const type = await db.leaveType.create({ data: { orgId, name: "Annual leave", code: "AL", daysAllowed: 12 } })
    const leave = (from: number, to: number, more = {}) => ({ orgId, employeeId: people.emp.employeeId, leaveTypeId: type.id, fromDate: at(from), toDate: at(to), days: to - from + 1, status: "APPROVED" as const, ...more })
    await db.leaveRequest.createMany({ data: [leave(1, 1, { isHalfDay: true, days: 0.5 }), leave(2, 3), leave(4, 4, { status: "PENDING" })] })
    await db.holiday.create({ data: { orgId, date: at(5), name: "Founders Day" } })
    const { days } = await mine("emp", week)
    expect(days.map((d) => [d.state, d.detail, d.payable])).toEqual([
      ["weekend", null, 1], ["half_leave", "Annual leave", 0.5], ["leave", "Annual leave", 1], ["leave", "Annual leave", 1],
      ["upcoming", null, null], ["holiday", "Founders Day", 1], ["weekend", null, 1],
    ])
    expect((await mine("far", week)).days.filter((d) => d.state === "leave")).toEqual([])
  })
})
