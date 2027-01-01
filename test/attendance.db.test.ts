// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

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
    for (const t of [db.attendanceRecord, db.leaveRequest, db.leaveType, db.holiday, db.employee, db.user, db.location]) await (t as typeof db.holiday).deleteMany({ where: { orgId } })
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

  it("adds up two half days of leave, and has nothing for an employee record that is gone", async () => {
    const { todayIso } = await mine("emp")
    const { weekOf } = await import("@/lib/attendance")
    const week = weekOf(todayIso, 1)
    const on = new Date(Date.parse(week.from) + 2 * DAY)
    for (const [name, code] of [["Annual leave", "AL"], ["Sick leave", "SL"]]) {
      const type = await db.leaveType.create({ data: { orgId, name, code, daysAllowed: 12 } })
      await db.leaveRequest.create({ data: { orgId, employeeId: people.emp.employeeId, leaveTypeId: type.id, fromDate: on, toDate: on, days: 0.5, isHalfDay: true, status: "APPROVED" } })
    }
    expect((await mine("emp", week)).days[2]).toMatchObject({ state: "leave", detail: "Annual leave + Sick leave", payable: 1 })
    const { myAttendance } = await import("@/server/attendance")
    expect(await myAttendance({ ...people.emp, employeeId: "removed" }, {})).toBeNull()
    expect(await myAttendance({ ...people.emp, employeeId: null }, {})).toBeNull()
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

  it("checks in by location: inside the office, outside with a reason, blocked, and without a position", async () => {
    const a = await act()
    const office = await db.location.create({ data: { orgId, name: "Gurugram HQ", city: "Gurugram", latitude: 28.4595, longitude: 77.0266, radiusM: 200 } })
    await db.employee.update({ where: { id: people.emp.employeeId }, data: { locationId: office.id } })
    const inside = { lat: 28.4596, lng: 77.0267, accuracy: 10 }
    const kmAway = { lat: 28.4685, lng: 77.0266, accuracy: 10 }
    const setMode = (geofence: string) => db.organization.update({ where: { id: orgId }, data: { settings: { geofence } } })
    const record = async () => db.attendanceRecord.findFirstOrThrow({ where: { employeeId: people.emp.employeeId } })
    try {
      // The rule is off until an admin turns it on: no position is kept
      expect((await a.checkIn(slug, "office", kmAway)).ok).toBe(true)
      expect(await record()).toMatchObject({ checkInLat: null, checkInInside: null })
      await db.attendanceRecord.deleteMany({ where: { orgId } })

      // Allow with a reason: outside asks for a reason, then saves it with the distance
      await setMode("flag")
      const first = await a.checkIn(slug, "office", kmAway)
      expect(first).toMatchObject({ ok: false, needReason: true })
      expect(first.message).toContain("from Gurugram HQ")
      expect(await db.attendanceRecord.count({ where: { orgId } })).toBe(0)
      expect((await a.checkIn(slug, "office", kmAway, "Client visit")).ok).toBe(true)
      expect(await record()).toMatchObject({ checkInInside: false, checkInOffice: "Gurugram HQ", checkInReason: "Client visit", status: "present" })
      expect((await record()).checkInDistance).toBeGreaterThan(900)
      expect((await mine("emp")).today.where.in).toMatchObject({ inside: false, office: "Gurugram HQ", reason: "Client visit" })

      // HR sees it in the list of outside check-ins; a colleague with nobody under them gets no list
      const { outsideCheckIns } = await import("@/server/attendance")
      const day = (await record()).date.toISOString().slice(0, 10)
      const listed = await outsideCheckIns({ ...people.emp, role: "HR_ADMIN" }, { from: day, to: day })
      expect(listed?.map((x) => x.spot.reason)).toEqual(["Client visit"])
      expect(await outsideCheckIns(people.emp, { from: day, to: day })).toBeNull()

      // Check-out keeps the place but is never blocked
      expect((await a.checkOut(slug, "", inside)).ok).toBe(true)
      expect(await record()).toMatchObject({ checkOutInside: true, checkOutOffice: "Gurugram HQ" })

      // Restrict: outside and no position are blocked; inside works with no reason; home is never blocked
      await db.attendanceRecord.deleteMany({ where: { orgId } })
      await setMode("restrict")
      expect(await a.checkIn(slug, "office", kmAway, "Please")).toMatchObject({ ok: false })
      expect(await a.checkIn(slug, "office", null)).toMatchObject({ ok: false })
      expect((await a.checkIn(slug, "office", inside)).ok).toBe(true)
      expect(await record()).toMatchObject({ checkInInside: true, checkInReason: null })
      await db.attendanceRecord.deleteMany({ where: { orgId } })
      // Work from home: never blocked, and the home position is not kept, at check-in or check-out
      expect((await a.checkIn(slug, "wfh", kmAway)).ok).toBe(true)
      expect((await a.checkOut(slug, "", kmAway)).ok).toBe(true)
      expect(await record()).toMatchObject({ checkInLat: null, checkInInside: null, checkOutLat: null, checkOutInside: null })

      // Off: no position is kept at all
      await db.attendanceRecord.deleteMany({ where: { orgId } })
      await setMode("off")
      expect((await a.checkIn(slug, "office", kmAway)).ok).toBe(true)
      expect(await record()).toMatchObject({ checkInLat: null, checkInInside: null })
    } finally {
      await db.attendanceRecord.deleteMany({ where: { orgId } })
      await db.employee.update({ where: { id: people.emp.employeeId }, data: { locationId: null } })
      await db.organization.update({ where: { id: orgId }, data: { settings: {} } })
    }
  })
})
