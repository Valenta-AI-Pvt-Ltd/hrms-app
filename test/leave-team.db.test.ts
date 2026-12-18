// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type LeaveStatus, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { orgToday } from "@/lib/dates"
import { awayRows, countAwayToday, decidedRequests, reportees, waitingRequests } from "@/server/leave-team"
import { holidayList } from "@/server/holiday-list"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => ({ requireActor: async () => session.actor }))
vi.mock("@/lib/preferences", async () => {
  const { makeDisplay } = await import("@/lib/display")
  return { getDisplay: async () => makeDisplay({ timeZone: "Asia/Kolkata", dateFormat: "d MMM yyyy" } as never) }
})
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const DAY = 86400000
const today = orgToday("Asia/Kolkata")
const day = (n: number) => new Date(today.getTime() + n * DAY)
const iso = (d: Date) => d.toISOString().slice(0, 10)
const people: Record<string, Actor & { employeeId: string }> = {}
const orgs: { id: string; slug: string }[] = []
const types: string[] = []
const inOrgs = () => ({ where: { orgId: { in: orgs.map((o) => o.id) } } })
const names = (rows: { name: string }[]) => rows.map((r) => r.name.split(" ")[0]).sort()

describe.skipIf(!enabled)("Leave tracker, team", () => {
  beforeAll(async () => {
    for (const n of ["a", "b"]) {
      const o = await db.organization.create({ data: { name: n, slug: `vitest-lt-${n}-${stamp}` } })
      orgs.push(o)
      types.push((await db.leaveType.create({ data: { orgId: o.id, name: "Annual leave", code: "AL", daysAllowed: 12 } })).id)
    }
    const add = async (k: string, org: number, role: Role, manager?: string) => {
      const u = await db.user.create({ data: { orgId: orgs[org].id, email: `${k}-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({
        data: { orgId: orgs[org].id, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", managerId: manager && people[manager].employeeId, joinDate: new Date("2020-03-02") },
      })
      people[k] = { userId: u.id, orgId: orgs[org].id, orgSlug: orgs[org].slug, role, employeeId: e.id } as (typeof people)[string]
    }
    await add("hr", 0, "HR_ADMIN")
    await add("mgr", 0, "MANAGER", "hr")
    await add("lead", 0, "EMPLOYEE", "mgr") // a team lead without the manager role
    await add("emp", 0, "EMPLOYEE", "lead")
    await add("left", 0, "EMPLOYEE", "lead")
    await add("solo", 0, "EMPLOYEE")
    await add("other", 1, "HR_ADMIN")
    await add("oemp", 1, "EMPLOYEE", "other")
    await db.employee.update({ where: { id: people.left.employeeId }, data: { status: "SEPARATED" } })
  })
  beforeEach(async () => {
    for (const t of [db.notification, db.leaveRequest, db.leaveBalance, db.holiday]) await (t as typeof db.holiday).deleteMany(inOrgs())
    await db.employee.updateMany({ ...inOrgs(), data: { locationId: null } })
    await db.location.deleteMany(inOrgs())
  })
  afterAll(async () => {
    for (const t of [db.notification, db.leaveRequest, db.leaveBalance, db.leaveType, db.holiday, db.auditLog]) await (t as typeof db.holiday).deleteMany(inOrgs())
    await db.employee.updateMany({ ...inOrgs(), data: { managerId: null, locationId: null } })
    await db.employee.deleteMany(inOrgs())
    await db.location.deleteMany(inOrgs())
    await db.user.deleteMany(inOrgs())
    await db.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db.$disconnect()
  })

  const leave = (k: string, from: number, to: number, status: LeaveStatus = "PENDING", more: object = {}) => {
    const p = people[k]
    return db.leaveRequest.create({
      data: { orgId: p.orgId, employeeId: p.employeeId, leaveTypeId: types[orgs.findIndex((o) => o.id === p.orgId)], fromDate: day(from), toDate: day(to), days: to - from + 1, status, ...more },
    })
  }

  it("lists only the people who report to me and still work here", async () => {
    await leave("emp", 5, 5)
    const mine = await reportees(people.lead, today)
    expect(names(mine)).toEqual(["emp"])
    expect(mine[0].waiting).toBe(true)
    expect(names(await reportees(people.mgr, today))).toEqual(["lead"])
    expect(await reportees(people.solo, today)).toEqual([])
  })

  it("shows who is away today and what is coming, for my team or for the whole company", async () => {
    await leave("emp", 0, 1, "APPROVED")
    await leave("emp", 10, 11)
    await leave("emp", 20, 20, "REJECTED")
    await leave("solo", 3, 3, "APPROVED")
    await leave("solo", -1, 1, "APPROVED")
    await leave("oemp", 0, 0, "APPROVED")
    const lead = await awayRows(people.lead, today)
    expect(names(lead.today)).toEqual(["emp"])
    expect(lead.next.map((r) => r.approved)).toEqual([false])
    const hr = await awayRows(people.hr, today)
    expect(names(hr.today)).toEqual(["emp", "solo"])
    expect(names(hr.next)).toEqual(["emp", "solo"])
    expect(await countAwayToday(people.hr, today)).toBe(2)
    expect(await countAwayToday(people.mgr, today)).toBe(0)
    expect(await countAwayToday(people.other, today)).toBe(1)
    expect((await reportees(people.lead, today))[0].status).toBe("leave")
  })

  it("gives a request to the person who may decide, with a note when the balance is too small", async () => {
    await db.leaveBalance.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, leaveTypeId: types[0], year: day(5).getUTCFullYear(), allocated: 1, pending: 2 } })
    const r = await leave("emp", 5, 5, "PENDING", { days: 2, reason: "Family" })
    const rows = await waitingRequests(people.lead, today)
    expect(rows.map((x) => [x.id, x.days, x.reason])).toEqual([[r.id, "2 days", "Family"]])
    expect(rows[0].note).toContain("Not enough balance")
    for (const k of ["mgr", "solo", "other"]) expect(await waitingRequests(people[k], today), k).toEqual([])
  })

  it("keeps decided requests with the approver and the reason", async () => {
    await leave("emp", 5, 5)
    session.actor = people.lead
    const { approveLeave, rejectLeave } = await import("@/server/actions/leave")
    const [first] = await waitingRequests(people.lead, today)
    expect((await rejectLeave({ requestId: first.id, reason: "Release week", orgSlug: people.lead.orgSlug })).ok).toBe(true)
    const second = await leave("emp", 7, 7)
    session.actor = people.mgr
    expect((await approveLeave({ requestId: second.id, orgSlug: people.mgr.orgSlug })).ok).toBe(false)
    session.actor = people.lead
    expect((await approveLeave({ requestId: second.id, orgSlug: people.lead.orgSlug })).ok).toBe(true)

    const no = await decidedRequests(people.lead, "rejected")
    expect(no.map((r) => [r.id, r.answer])).toEqual([[first.id, "Release week"]])
    expect(no[0].decided).toContain("by lead Test")
    expect((await decidedRequests(people.hr, "approved")).map((r) => r.id)).toEqual([second.id])
    for (const k of ["mgr", "solo", "emp", "other"]) expect(await decidedRequests(people[k], "approved"), k).toEqual([])
  })

  it("tells the approver about a new request, or HR when nobody is above", async () => {
    const { applyLeave } = await import("@/server/actions/leave")
    // A working day in January of next year: always in the future and inside one year
    const when = new Date(Date.UTC(today.getUTCFullYear() + 1, 0, 11))
    while ([0, 6].includes(when.getUTCDay())) when.setUTCDate(when.getUTCDate() + 1)
    const ask = async (k: string) => {
      session.actor = people[k]
      return applyLeave({ leaveTypeId: types[0], fromDate: iso(when), toDate: iso(when), orgSlug: people[k].orgSlug })
    }
    expect(await ask("emp")).toMatchObject({ ok: true, days: 1 })
    const told = await db.notification.findMany(inOrgs())
    expect(told.map((n) => [n.userId, n.type, n.link])).toEqual([[people.lead.userId, "approval", `/${orgs[0].slug}/leave/team?tab=requests`]])
    expect(told[0].body).toContain("emp Test asked for 1 day of annual leave")
    expect((await ask("solo")).ok).toBe(true)
    expect(await db.notification.count({ where: { userId: people.hr.userId } })).toBe(1)
    expect(await db.notification.count(inOrgs())).toBe(2)
  })

  it("shows the holidays of one country, one card for the same day at several locations", async () => {
    const orgId = orgs[0].id
    const place = async (name: string, country: string) => (await db.location.create({ data: { orgId, name, city: name, country } })).id
    const [pune, delhi, kl] = [await place("Pune", "India"), await place("Delhi", "India"), await place("KL", "Malaysia")]
    await db.employee.update({ where: { id: people.emp.employeeId }, data: { locationId: kl } })
    const add = (locationId: string | null, n: number, name: string, isOptional = false) => db.holiday.create({ data: { orgId, locationId, date: day(n), name, isOptional } })
    await add(pune, 2, "Optional day", true)
    await add(pune, 3, "Festival")
    await add(delhi, 3, "Festival")
    await add(kl, 4, "Malaysia Day")
    await add(null, 5, "Company day")
    await db.holiday.create({ data: { orgId: orgs[1].id, date: day(3), name: "Not ours" } })

    // Both years, so the test also works in the last days of December
    const all = async (country?: string, k = "hr") => {
      const first = await holidayList(people[k], today, { country })
      const cards = []
      for (const y of first.years) cards.push(...(await holidayList(people[k], today, { country, year: String(y) })).cards)
      return { ...first, cards }
    }
    const india = await all("India")
    expect(india.countries).toEqual(["India", "Malaysia"])
    expect(india.cards.map((c) => [c.name, c.where, c.next])).toEqual([
      ["Optional day", "Pune", null],
      ["Festival", null, "Next holiday, in 3 days"],
      ["Company day", null, null],
    ])
    const own = await all(undefined, "emp") // opens on the country of the person
    expect(own.country).toBe("Malaysia")
    expect(own.cards.map((c) => c.name)).toEqual(["Malaysia Day", "Company day"])
    expect((await all("Nowhere")).country).toBe("India")
    expect((await holidayList(people.hr, today, { year: "1999" })).year).toBe(today.getUTCFullYear())
  })
})
