// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database,
// because server/home.ts uses the app's own database client.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url

// The app's client, with a query counter and a switch that makes one operation fail.
// lib/prisma.ts picks it up from globalThis outside production.
let queries = 0
// Fails the operations it matches: "Model.operation", optionally only when the select has a field
let failOn: string | null = null
let failOnlyWithField: string | null = null
const base = enabled ? new PrismaClient({ datasourceUrl: url, log: [{ emit: "event", level: "query" }] }) : null
base?.$on("query", () => {
  queries++
})
const app = base?.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const select = (args as { select?: Record<string, unknown> }).select
        if (failOn === `${model}.${operation}` && (!failOnlyWithField || select?.[failOnlyWithField]))
          throw new Error(`forced failure: ${failOn}`)
        return query(args)
      },
    },
  },
})
if (enabled) (globalThis as unknown as { unscopedPrisma: unknown }).unscopedPrisma = app

// getApprovalRows asks requireActor who is signed in; the test says who.
type TestActor = { userId: string; orgId: string; orgSlug: string; role: Role; employeeId: string | null }
const session = vi.hoisted(() => ({ actor: null as unknown }))
// Only requireActor is used on this path; the real module loads next-auth, which needs Next.js.
vi.mock("@/lib/access", () => ({
  requireActor: async () => {
    if (!session.actor) throw new Error("Not signed in")
    return session.actor
  },
}))
const signIn = (a: TestActor) => {
  session.actor = a
}

const db = base!
const stamp = Date.now()
const DAY = 86400000
let orgId = "", slug = ""
const people: Record<string, { user: string; emp: string }> = {}
const actor = (k: string, role: Role): TestActor => ({ userId: people[k].user, orgId, orgSlug: slug, role, employeeId: people[k].emp })

async function addPerson(k: string, role: Role, managerId: string | null, extra: Record<string, unknown> = {}) {
  const u = await db.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role, isActive: true } })
  const e = await db.employee.create({
    data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", managerId, joinDate: new Date("2022-01-03"), ...extra },
  })
  people[k] = { user: u.id, emp: e.id }
  return e.id
}

describe.skipIf(!enabled)("getHomeData", () => {
  let typeCL = ""

  beforeAll(async () => {
    const org = await db.organization.create({ data: { name: "Home test", slug: `vitest-home-${stamp}` } })
    orgId = org.id
    slug = org.slug
    typeCL = (await db.leaveType.create({ data: { orgId, name: "Casual Leave", code: "CL", daysAllowed: 12 } })).id
    const secret = (await db.leaveType.create({ data: { orgId, name: "Bereavement-Hidden", code: "BH", daysAllowed: 5 } })).id

    await addPerson("hr", "HR_ADMIN", null)
    const mgr = await addPerson("mgr", "MANAGER", null)
    await addPerson("emp", "EMPLOYEE", mgr)
    await addPerson("emp2", "EMPLOYEE", mgr, { phone: "+91 99999 12345" })
    await addPerson("loner", "EMPLOYEE", null) // no manager and no reports (so is hr)

    const now = new Date()
    const day0 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    const pending = (k: string) => ({ orgId, employeeId: people[k].emp, leaveTypeId: typeCL, fromDate: new Date(day0.getTime() + 20 * DAY), toDate: new Date(day0.getTime() + 20 * DAY), days: 1, status: "PENDING" as const })
    await db.leaveRequest.createMany({
      data: [
        pending("emp"),
        pending("loner"), // not the manager's report
        // emp2 is on leave today, with a type and reason nobody else may see
        { orgId, employeeId: people.emp2.emp, leaveTypeId: secret, fromDate: new Date(day0.getTime() - 2 * DAY), toDate: new Date(day0.getTime() + 2 * DAY), days: 5, status: "APPROVED", reason: "SECRET-REASON-TEXT" },
      ],
    })
    await db.timesheet.createMany({
      data: [
        { orgId, employeeId: people.emp.emp, weekStart: new Date("2026-11-02"), status: "submitted", totalHours: 40 },
        { orgId, employeeId: people.loner.emp, weekStart: new Date("2026-11-02"), status: "submitted", totalHours: 38 },
      ],
    })
    await db.notification.createMany({
      data: [
        { orgId, userId: people.emp.user, type: "leave", title: "Leave rejected", body: "x" },
        { orgId, userId: people.emp.user, type: "leave", title: "Leave approved", body: "x" },
        { orgId, userId: people.emp.user, type: "helpdesk", title: "New reply on your ticket", body: "x" },
        { orgId, userId: people.emp.user, type: "helpdesk", title: "New reply on your ticket", body: "x", isRead: true },
      ],
    })
    await db.organizationInvite.create({
      data: { orgId, email: `late-${stamp}@example.test`, invitedById: people.hr.user, expiresAt: new Date(Date.now() + 7 * DAY), createdAt: new Date(Date.now() - 5 * DAY) },
    })
    await db.helpDeskTicket.create({ data: { orgId, title: "No owner", description: "x", category: "IT", createdById: people.emp.user } })
  })

  afterAll(async () => {
    const w = { where: { orgId } }
    await db.notification.deleteMany(w)
    await db.helpDeskTicket.deleteMany(w)
    await db.organizationInvite.deleteMany(w)
    await db.timesheet.deleteMany(w)
    await db.attendanceRecord.deleteMany(w)
    await db.leaveRequest.deleteMany(w)
    await db.leaveBalance.deleteMany(w)
    await db.employee.updateMany({ ...w, data: { managerId: null } })
    await db.employee.deleteMany(w)
    await db.leaveType.deleteMany(w)
    await db.user.deleteMany(w)
    await db.organization.deleteMany({ where: { id: orgId } })
    await db.$disconnect()
  })

  it("counts the same approvals as the Approvals page lists, for each role", async () => {
    const { getHomeData } = await import("@/server/home")
    const { getApprovalRows } = await import("@/server/employees-people")
    for (const [k, role] of [["emp", "EMPLOYEE"], ["mgr", "MANAGER"], ["hr", "HR_ADMIN"]] as const) {
      const a = actor(k, role)
      signIn(a)
      const home = await getHomeData(a)
      // The page is "not found" for someone with no reports who is not HR
      const rows = await getApprovalRows(slug, {}).catch(() => [])
      const count = (kind: string) => home.attention.find((i) => i.kind === kind)?.count ?? 0
      expect(count("leave_approvals"), `${k} leave`).toBe(rows.filter((r) => r.kind === "Leave").length)
      expect(count("timesheet_approvals"), `${k} timesheets`).toBe(rows.filter((r) => r.kind === "Timesheet").length)
    }
    // And the figures themselves: the manager sees their report's requests, HR sees everyone's
    signIn(actor("mgr", "MANAGER"))
    expect((await getApprovalRows(slug, {})).length).toBe(2)
    signIn(actor("hr", "HR_ADMIN"))
    expect((await getApprovalRows(slug, {})).length).toBe(4)
  })

  it("gives each role its own attention items, and leaves out zeros", async () => {
    const { getHomeData } = await import("@/server/home")
    // Nobody sent a day of the last week, which always has five working days
    const kinds = async (k: string, role: Role) => (await getHomeData(actor(k, role))).attention.map((i) => `${i.kind}:${i.count}`).sort()
    expect(await kinds("emp", "EMPLOYEE")).toEqual(["leave_sent_back:1", "ticket_updates:1", "timesheet_due:5"])
    expect(await kinds("mgr", "MANAGER")).toEqual(["leave_approvals:1", "timesheet_approvals:1", "timesheet_due:5"])
    expect(await kinds("hr", "HR_ADMIN")).toEqual([
      "leave_approvals:2", "no_manager:2", "stale_invites:1", "timesheet_approvals:2", "timesheet_due:5", "unassigned_tickets:1",
    ])
  })

  it("never gives an employee another person's leave type, reason, balance, email or phone", async () => {
    const { getHomeData } = await import("@/server/home")
    const home = await getHomeData(actor("emp", "EMPLOYEE"))
    expect(home.unavailable).toEqual([])
    const json = JSON.stringify(home)
    expect(json).not.toContain("SECRET-REASON-TEXT")
    expect(json).not.toContain("99999")
    expect(json).not.toContain("@example.test")
    // emp2 shows as on leave, by name only
    expect(home.today!.onLeave).toEqual([{ id: people.emp2.emp, name: "emp2 Test", image: null, designation: null, inTeam: false, until: expect.any(String) }])
    // The only balances are the employee's own (one row per active type), and no leave type
    // appears anywhere else in the payload
    const own = await db.leaveBalance.findMany({ where: { orgId, employeeId: people.emp.emp } })
    expect(home.snapshot!.balances.map((b) => b.leaveTypeId).sort()).toEqual(own.map((b) => b.leaveTypeId).sort())
    const { snapshot, ...rest } = home
    expect(JSON.stringify(rest)).not.toContain("Bereavement-Hidden")
    expect(snapshot).not.toBeNull()
    expect(home.today!.headcount).toBeNull()
  })

  it("lists a manager's team first", async () => {
    const { getHomeData } = await import("@/server/home")
    const home = await getHomeData(actor("mgr", "MANAGER"))
    expect(home.today!.onLeave[0]).toMatchObject({ id: people.emp2.emp, inTeam: true })
  })

  it("makes the same number of queries however big the workspace is", async () => {
    const { getHomeData } = await import("@/server/home")
    const hr = actor("hr", "HR_ADMIN")
    const measure = async () => {
      queries = 0
      await getHomeData(hr)
      return queries
    }
    await measure() // first call creates leave balance rows
    const small = await measure()

    // 30 more people, each on leave today, checked in, with a pending request and a birthday this week
    const now = new Date()
    const day0 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    for (let i = 0; i < 30; i++) {
      const id = await addPerson(`pad${i}`, "EMPLOYEE", people.mgr.emp, { dateOfBirth: new Date(Date.UTC(1990, day0.getUTCMonth(), day0.getUTCDate())) })
      await db.leaveRequest.create({ data: { orgId, employeeId: id, leaveTypeId: typeCL, fromDate: day0, toDate: day0, days: 1, status: "APPROVED" } })
      await db.leaveRequest.create({ data: { orgId, employeeId: id, leaveTypeId: typeCL, fromDate: new Date(day0.getTime() + 30 * DAY), toDate: new Date(day0.getTime() + 30 * DAY), days: 1, status: "PENDING" } })
    }
    const big = await measure()
    expect(big).toBe(small)
    expect(small).toBeLessThan(35)
  })

  it("still returns the other blocks when one query fails", async () => {
    const { getHomeData } = await import("@/server/home")
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      // The Today block's "who is on leave" query (the only one selecting the employee)
      failOn = "LeaveRequest.findMany"
      failOnlyWithField = "employee"
      const home = await getHomeData(actor("hr", "HR_ADMIN"))
      expect(home.unavailable).toEqual(["today"])
      expect(home.today).toBeNull()
      expect(home.attention.length).toBeGreaterThan(0)
      expect(home.snapshot).not.toBeNull()
      expect(home.attendance).not.toBeNull()

      failOn = "Notification.groupBy"
      failOnlyWithField = null
      const home2 = await getHomeData(actor("emp", "EMPLOYEE"))
      expect(home2.unavailable).toEqual(["attention"])
      expect(home2.attention).toEqual([])
      expect(home2.today).not.toBeNull()
    } finally {
      failOn = null
      failOnlyWithField = null
      spy.mockRestore()
    }
  })
})
