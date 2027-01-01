// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database,
// because server/approvals.ts uses the app's own database client.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { orgToday } from "@/lib/dates"
import { PrismaClient, type Role } from "@prisma/client"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? new PrismaClient({ datasourceUrl: url }) : null)!

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => ({
  requireActor: async () => {
    if (!session.actor) throw new Error("Not signed in")
    return session.actor
  },
}))

const stamp = Date.now()
const DAY = 86400000
let orgId = "", slug = "", typeCL = ""
const people: Record<string, { user: string; emp: string; role: Role }> = {}
const who = (k: string) => ({ userId: people[k].user, orgId, orgSlug: slug, role: people[k].role, employeeId: people[k].emp })
// The day of the company, not of UTC: after midnight in India they differ
const today = () => orgToday("Asia/Kolkata")

async function person(k: string, role: Role, manager: string | null) {
  const u = await db.user.create({ data: { orgId, email: `${k}-${stamp}@example.test`, name: k, role, isActive: true } })
  const e = await db.employee.create({
    data: { orgId, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "T", managerId: manager ? people[manager].emp : null },
  })
  people[k] = { user: u.id, emp: e.id, role }
}
const settings = (s: Record<string, unknown>) => db.organization.update({ where: { id: orgId }, data: { settings: s as object } })
const ask = async (k: string) => {
  const { approvalsFor } = await import("@/server/approvals")
  const a = await approvalsFor(who(k))
  return a.mine.leave.map((p) => p.employeeId).sort()
}

describe.skipIf(!enabled)("approval routing", () => {
  beforeAll(async () => {
    const org = await db.organization.create({ data: { name: "Routing", slug: `vitest-routing-${stamp}` } })
    orgId = org.id
    slug = org.slug
    typeCL = (await db.leaveType.create({ data: { orgId, name: "Casual", code: "CL", daysAllowed: 12 } })).id
    await person("hr", "HR_ADMIN", null)
    await person("ceo", "MANAGER", null)
    await person("head", "MANAGER", "ceo")
    await person("lead", "EMPLOYEE", "head") // a team lead without the Manager role
    await person("dev", "EMPLOYEE", "lead")
    await person("dev2", "EMPLOYEE", "lead")
    const later = new Date(today().getTime() + 30 * DAY)
    for (const k of ["dev", "ceo"]) {
      await db.leaveRequest.create({ data: { orgId, employeeId: people[k].emp, leaveTypeId: typeCL, fromDate: later, toDate: later, days: 1, status: "PENDING" } })
    }
  })

  beforeEach(async () => {
    await settings({})
    await db.user.updateMany({ where: { orgId }, data: { isActive: true } })
    await db.leaveRequest.deleteMany({ where: { orgId, status: "APPROVED" } })
  })

  afterAll(async () => {
    const w = { where: { orgId } }
    await db.notification.deleteMany(w)
    await db.leaveRequest.deleteMany(w)
    await db.leaveBalance.deleteMany(w)
    await db.employee.updateMany({ ...w, data: { managerId: null } })
    await db.employee.deleteMany(w)
    await db.leaveType.deleteMany(w)
    await db.user.deleteMany(w)
    await db.organization.deleteMany({ where: { id: orgId } })
    await db.$disconnect()
  })

  it("sends a request to the direct manager, even one with the Employee role; HR sees everything", async () => {
    expect(await ask("lead")).toEqual([people.dev.emp])
    expect(await ask("head")).toEqual([])
    // The CEO has no manager, so their request is with HR
    expect(await ask("hr")).toEqual([people.ceo.emp, people.dev.emp].sort())
    expect(await ask("dev2")).toEqual([])
  })

  it("moves up the line while the manager is on leave today, or switched off", async () => {
    await db.leaveRequest.create({ data: { orgId, employeeId: people.lead.emp, leaveTypeId: typeCL, fromDate: today(), toDate: today(), days: 1, status: "APPROVED" } })
    expect(await ask("lead")).toEqual([])
    expect(await ask("head")).toEqual([people.dev.emp])

    await db.leaveRequest.deleteMany({ where: { orgId, status: "APPROVED" } })
    await db.user.update({ where: { id: people.lead.user }, data: { isActive: false } })
    await db.user.update({ where: { id: people.head.user }, data: { isActive: false } })
    expect(await ask("ceo")).toEqual([people.dev.emp])
  })

  it("leaves everything to HR in hr mode", async () => {
    await settings({ leaveApprover: "hr" })
    expect(await ask("lead")).toEqual([])
    expect(await ask("head")).toEqual([])
    expect(await ask("hr")).toEqual([people.ceo.emp, people.dev.emp].sort())
  })

  it("never lets anyone act on their own request", async () => {
    const { loadRouting, canAct } = await import("@/server/approvals")
    const { unscopedPrisma } = await import("@/lib/prisma")
    const r = await loadRouting(unscopedPrisma, orgId)
    expect(canAct(r, who("dev"), "leave", people.dev.emp)).toBe(false)
    expect(canAct(r, { role: "HR_ADMIN", employeeId: people.dev.emp }, "leave", people.dev.emp)).toBe(false)
    expect(canAct(r, who("lead"), "leave", people.dev.emp)).toBe(true)
    expect(canAct(r, who("head"), "leave", people.dev.emp)).toBe(false)
  })

  it("shows the Approvals page to HR and to anyone with reports, with the same rows Home counts", async () => {
    const { getApprovalRows } = await import("@/server/employees-people")
    const { getHomeData } = await import("@/server/home")
    for (const k of ["lead", "head", "hr"]) {
      session.actor = who(k)
      const rows = await getApprovalRows(slug, {})
      const home = await getHomeData(who(k))
      expect(home.attention.find((i) => i.kind === "leave_approvals")?.count ?? 0, k).toBe(rows.length)
    }
    session.actor = who("dev")
    await expect(getApprovalRows(slug, {})).rejects.toThrow("Not found")
  })

  it("reminds the approver once about a request waiting too long, and HR when it is with HR", async () => {
    const { approvalsFor, remindOverdue } = await import("@/server/approvals")
    await settings({ approvalReminderDays: 2 })
    await db.leaveRequest.updateMany({ where: { orgId, status: "PENDING" }, data: { createdAt: new Date(Date.now() - 3 * DAY), remindedAt: null } })
    await db.notification.deleteMany({ where: { orgId } })

    const a = await approvalsFor(who("hr"))
    expect(await remindOverdue(orgId, slug, a.routing, a.pending)).toBe(2)
    const notes = await db.notification.findMany({ where: { orgId }, select: { userId: true, link: true, body: true } })
    expect(notes.map((n) => n.userId).sort()).toEqual([people.hr.user, people.lead.user].sort())
    expect(notes[0].link).toBe(`/${slug}/people/approvals`)

    // A second page load, even with the old snapshot of pending requests, reminds nobody again
    expect(await remindOverdue(orgId, slug, a.routing, a.pending)).toBe(0)
    const b = await approvalsFor(who("hr"))
    expect(await remindOverdue(orgId, slug, b.routing, b.pending)).toBe(0)
    expect(await db.notification.count({ where: { orgId } })).toBe(2)

    // Home flags the overdue request for its approver
    const { getHomeData } = await import("@/server/home")
    const home = await getHomeData(who("lead"))
    expect(home.attention.find((i) => i.kind === "overdue_approvals")?.count).toBe(1)
  })
})
