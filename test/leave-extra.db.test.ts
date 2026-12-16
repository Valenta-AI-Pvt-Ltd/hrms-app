// Leave grant, comp off and work from home.
// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { orgToday } from "@/lib/dates"
import { balancesFor } from "@/lib/leave-balances"
import { compOffRows, grantOptions, grantRows, myCredits, waitingCompOff } from "@/server/leave-credits"
import { reportees } from "@/server/leave-team"
import { myWfh, waitingWfh, wfhTeamRows } from "@/server/wfh"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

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
const today = orgToday("Asia/Kolkata")
const day = (n: number) => new Date(today.getTime() + n * DAY)
const iso = (d: Date) => d.toISOString().slice(0, 10)
/** The next (or last) day from n that is, or is not, a weekend day. */
const find = (n: number, step: number, weekend: boolean) => {
  while ([0, 6].includes(day(n).getUTCDay()) !== weekend) n += step
  return day(n)
}
const people: Record<string, Actor & { employeeId: string }> = {}
const orgs: { id: string; slug: string }[] = []
let annual = ""
const inOrgs = () => ({ where: { orgId: { in: orgs.map((o) => o.id) } } })
const as = (k: string) => {
  session.actor = people[k]
  return people[k].orgSlug
}
const act = () => import("@/server/actions/leave-extra")
const balance = async (k: string, type = annual, year = today.getUTCFullYear()) => (await balancesFor(people[k].orgId, people[k].employeeId, year)).find((b) => b.leaveTypeId === type)
const told = async (k: string) => (await db.notification.findMany({ where: { userId: people[k].userId } })).map((n) => n.title)

describe.skipIf(!enabled)("extra leave days and work from home", () => {
  beforeAll(async () => {
    for (const n of ["a", "b"]) orgs.push(await db.organization.create({ data: { name: n, slug: `vitest-lx-${n}-${stamp}` } }))
    annual = (await db.leaveType.create({ data: { orgId: orgs[0].id, name: "Annual leave", code: "AL", daysAllowed: 2, carryForward: true } })).id
    const add = async (k: string, org: number, role: Role, manager?: string) => {
      const u = await db.user.create({ data: { orgId: orgs[org].id, email: `${k}-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId: orgs[org].id, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", managerId: manager && people[manager].employeeId } })
      people[k] = { userId: u.id, orgId: orgs[org].id, orgSlug: orgs[org].slug, role, employeeId: e.id } as (typeof people)[string]
    }
    await add("hr", 0, "HR_ADMIN")
    await add("mgr", 0, "MANAGER", "hr")
    await add("emp", 0, "EMPLOYEE", "mgr")
    await add("far", 0, "EMPLOYEE", "hr")
    await add("other", 1, "HR_ADMIN")
  })
  beforeEach(async () => {
    for (const t of [db.notification, db.leaveCredit, db.wfhRequest, db.leaveRequest, db.leaveBalance, db.auditLog]) await (t as typeof db.leaveCredit).deleteMany(inOrgs())
  })
  afterAll(async () => {
    for (const t of [db.notification, db.leaveCredit, db.wfhRequest, db.leaveRequest, db.leaveBalance, db.leaveType, db.auditLog]) await (t as typeof db.leaveCredit).deleteMany(inOrgs())
    await db.employee.updateMany({ ...inOrgs(), data: { managerId: null } })
    await db.employee.deleteMany(inOrgs())
    await db.user.deleteMany(inOrgs())
    await db.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db.$disconnect()
  })

  const grant = (who: string, to: string, more: object = {}) => {
    const slug = as(who)
    return act().then((a) => a.giveLeave(slug, { employeeId: people[to].employeeId, leaveTypeId: annual, days: 1.5, validUntil: iso(day(20)), reason: "Release weekend", ...more }))
  }

  it("a manager grants to reportees only, HR to everybody, nobody to themselves", async () => {
    expect(await grant("mgr", "emp")).toEqual({ ok: true, message: "Leave granted" })
    expect((await balance("emp"))!.creditLeft).toBe(1.5)
    expect(await told("emp")).toEqual(["You got extra leave"])
    for (const [who, to] of [["mgr", "far"], ["mgr", "mgr"], ["hr", "hr"], ["emp", "far"], ["other", "emp"]]) expect((await grant(who, to)).ok, `${who} to ${to}`).toBe(false)
    expect((await grant("hr", "far")).ok).toBe(true)
    for (const bad of [{ days: 0 }, { days: 0.3 }, { days: 11 }, { validUntil: iso(day(-1)) }, { validUntil: iso(day(400)) }, { validUntil: "" }, { reason: " " }, { leaveTypeId: "x" }]) expect((await grant("mgr", "emp", bad)).ok, JSON.stringify(bad)).toBe(false)
    expect((await grantRows(people.mgr)).map((r) => [r.person.name, r.days, r.left, r.by])).toEqual([["emp Test", 1.5, 1.5, "mgr Test"]])
    expect((await grantRows(people.hr)).length).toBe(2)
    expect(await grantRows(people.other)).toEqual([])
    expect((await grantOptions(people.mgr)).people.length).toBe(1)
    expect(await db.auditLog.count({ where: { orgId: orgs[0].id, action: "leave.granted" } })).toBe(2)
  })

  it("granted days can be used until the last day, not after, and then leave the balance", async () => {
    // Granted in the past, so the test does not depend on the calendar: 1 day, valid for the next days
    const first = find(1, 1, false)
    const credit = await db.leaveCredit.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, kind: "GRANT", leaveTypeId: annual, days: 1, startsOn: day(-5), validUntil: first, reason: "x", status: "APPROVED" } })
    const year = first.getUTCFullYear()
    expect((await balance("emp", annual, year))!.creditLeft).toBe(1)
    await balance("emp", annual, year)
    await db.leaveBalance.updateMany({ where: { employeeId: people.emp.employeeId, year }, data: { adjusted: -2 } }) // only the granted day is left
    const { applyLeave, cancelLeave } = await import("@/server/actions/leave")
    const slug = as("emp")
    const ask = (d: Date) => applyLeave({ leaveTypeId: annual, fromDate: iso(d), toDate: iso(d), orgSlug: slug })
    let later = new Date(first.getTime() + DAY)
    while ([0, 6].includes(later.getUTCDay())) later = new Date(later.getTime() + DAY)
    if (later.getUTCFullYear() === year) expect((await ask(later)).message).toContain("cannot be used on these dates")
    expect((await ask(first)).ok).toBe(true)
    expect(await balance("emp", annual, year)).toMatchObject({ creditUsed: 1, creditLeft: 0, pending: 1 })
    const req = await db.leaveRequest.findFirstOrThrow({ where: { employeeId: people.emp.employeeId } })
    expect((await cancelLeave({ requestId: req.id, orgSlug: slug })).ok).toBe(true)
    expect(await balance("emp", annual, year)).toMatchObject({ creditUsed: 0, creditLeft: 1, pending: 0 })
    await db.leaveCredit.update({ where: { id: credit.id }, data: { validUntil: day(-1) } })
    expect(await balance("emp", annual, year)).toMatchObject({ creditUsed: 0, creditLeft: 0 })
    expect((await myCredits(people.emp))[0]).toMatchObject({ expired: true, left: 0, taken: 0 })
  })

  it("open granted days are not carried into the next year a second time", async () => {
    await db.leaveCredit.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, kind: "GRANT", leaveTypeId: annual, days: 3, startsOn: today, validUntil: new Date(Date.UTC(today.getUTCFullYear() + 1, 1, 10)), reason: "x", status: "APPROVED" } })
    await balance("emp")
    expect(await balance("emp", annual, today.getUTCFullYear() + 1)).toMatchObject({ carried: 2, creditLeft: 3 })
  })

  it("comp off: for a day off that was worked, approved by the leave approver, once per day", async () => {
    const { requestCompOff, answerCompOff, withdrawCompOff } = await act()
    const weekend = find(-1, -1, true)
    const ask = (d: Date, days: 1 | 0.5 = 1) => requestCompOff(as("emp"), { workedOn: iso(d), days, reason: "Server move" })
    expect((await ask(find(-1, -1, false))).message).toMatch(/normal working day/)
    expect((await ask(find(1, 1, true))).message).toMatch(/already worked/)
    expect((await ask(find(-70, -1, true))).message).toMatch(/60 days/)
    const both = await Promise.all([ask(weekend), ask(weekend)])
    expect(both.filter((r) => r.ok).length).toBe(1)
    expect(await told("mgr")).toEqual(["Comp off request"])
    expect([await waitingCompOff(people.mgr), await waitingCompOff(people.far), await waitingCompOff(people.other)].map((r) => r.length)).toEqual([1, 0, 0])
    const [row] = await compOffRows(people.mgr)
    expect(row).toMatchObject({ canDecide: true, days: 1, note: "No check-in on that day" })
    for (const k of ["emp", "far", "other"]) expect((await answerCompOff(as(k), row.id, null)).ok, k).toBe(false)
    expect((await answerCompOff(as("mgr"), row.id, " ")).ok).toBe(false)
    expect((await answerCompOff(as("mgr"), row.id, null)).ok).toBe(true)
    expect((await answerCompOff(as("mgr"), row.id, "Too late")).ok).toBe(false)
    const type = await db.leaveType.findFirstOrThrow({ where: { orgId: orgs[0].id, code: "COMPOFF" } })
    expect((await balance("emp", type.id))!.creditLeft).toBe(1)
    expect(await balance("far", type.id)).toBeUndefined() // not shown to people without comp off
    expect((await myCredits(people.emp))[0]).toMatchObject({ status: "APPROVED", left: 1, type: "Comp off" })
    expect(await told("emp")).toEqual(["Comp off approved"])

    const before = find(Math.round((weekend.getTime() - today.getTime()) / DAY) - 3, -1, true)
    expect((await ask(before, 0.5)).ok).toBe(true)
    const mine = (await myCredits(people.emp)).find((r) => r.status === "PENDING")!
    expect((await withdrawCompOff(as("far"), mine.id)).ok).toBe(false)
    expect((await withdrawCompOff(as("emp"), mine.id)).ok).toBe(true)
    expect((await ask(before, 0.5)).ok).toBe(true) // can ask again
  })

  it("work from home: asked, approved and shown, never on leave days or twice", async () => {
    const { requestWfh, answerWfh, withdrawWfh } = await act()
    const at = find(2, 1, false)
    const ask = (from: Date, to = from) => requestWfh(as("emp"), { from: iso(from), to: iso(to), reason: "Plumber at home" })
    expect((await ask(day(-1))).ok).toBe(false)
    expect((await ask(find(1, 1, true))).message).toMatch(/no working days/)
    const both = await Promise.all([ask(at), ask(at)])
    expect(both.filter((r) => r.ok).length).toBe(1)
    expect(await told("mgr")).toEqual(["Work from home request"])
    expect([(await waitingWfh(people.mgr)).length, (await waitingWfh(people.far)).length, (await waitingWfh(people.other)).length]).toEqual([1, 0, 0])
    const [row] = await wfhTeamRows(people.mgr, "waiting")
    expect(row).toMatchObject({ days: "1 day", reason: "Plumber at home", note: null })
    for (const k of ["emp", "far", "other"]) expect((await answerWfh(as(k), row.id, null)).ok, k).toBe(false)
    expect((await answerWfh(as("mgr"), row.id, null)).ok).toBe(true)
    expect((await wfhTeamRows(people.mgr, "approved"))[0].decided).toContain("by mgr Test")
    expect(await wfhTeamRows(people.far, "approved")).toEqual([])
    expect((await myWfh(people.emp))[0]).toMatchObject({ status: "APPROVED", canCancel: true })
    expect((await withdrawWfh(as("far"), row.id)).ok).toBe(false)
    expect((await withdrawWfh(as("emp"), row.id)).ok).toBe(true)

    await db.leaveRequest.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, leaveTypeId: annual, fromDate: at, toDate: at, days: 1 } })
    expect((await ask(at)).message).toMatch(/leave on some/)

    await db.wfhRequest.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, fromDate: today, toDate: today, days: 1, reason: "x", status: "APPROVED" } })
    const status = (await reportees(people.mgr, today))[0].status
    expect(status).toBe([0, 6].includes(today.getUTCDay()) ? "off" : "wfh")
  })
})
