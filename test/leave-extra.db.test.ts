// Leave grant, comp off and work from home.
// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { orgToday } from "@/lib/dates"
import { leftAfterPending } from "@/lib/load-credits"
import { balancesFor } from "@/lib/leave-balances"
import { compOffRows, grantOptions, grantRows, myCredits, waitingCompOff } from "@/server/leave-credits"
import { reportees, waitingRequests } from "@/server/leave-team"
import { myWfh, waitingWfh, wfhTeamRows } from "@/server/wfh"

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
    expect(await db.leaveBalance.count({ where: { leaveTypeId: type.id } })).toBe(1) // and no empty row for them
    expect(type.madeByApp).toBe(true)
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

  // A Friday in the future whose next Wednesday is in the same year
  const friday = (() => {
    let d = day(1)
    while (d.getUTCDay() !== 5 || new Date(d.getTime() + 5 * DAY).getUTCFullYear() !== d.getUTCFullYear()) d = new Date(d.getTime() + DAY)
    return d
  })()
  const from = (d: Date, n: number) => new Date(d.getTime() + n * DAY)
  const year = friday.getUTCFullYear()
  const credit = (days: number, validUntil: Date, more: object = {}) =>
    db.leaveCredit.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, kind: "GRANT", leaveTypeId: annual, days, startsOn: day(-5), validUntil, reason: "x", status: "APPROVED", ...more } })
  const stored = (y = year) => db.leaveBalance.findFirstOrThrow({ where: { employeeId: people.emp.employeeId, leaveTypeId: annual, year: y } }) // as saved, nothing worked out again
  const normal = async (days: number) => {
    await balance("emp", annual, year)
    await db.leaveBalance.updateMany({ where: { employeeId: people.emp.employeeId, leaveTypeId: annual, year }, data: { adjusted: days - 2, carried: 0 } })
  }
  const apply = async (a: Date, b = a) => (await import("@/server/actions/leave")).applyLeave({ leaveTypeId: annual, fromDate: iso(a), toDate: iso(b), orgSlug: as("emp") })
  const latest = () => db.leaveRequest.findFirstOrThrow({ where: { employeeId: people.emp.employeeId }, orderBy: { createdAt: "desc" } })

  it("granted days pay only for the leave days they are valid on", async () => {
    await credit(3, friday)
    await normal(0)
    const no = await apply(friday, from(friday, 5)) // Friday to Wednesday: 4 working days, the grant covers one
    expect(no).toMatchObject({ ok: false, message: "Insufficient balance. Available: 1 days. 2 extra days cannot be used on these dates" })
    await normal(3)
    expect(await apply(friday, from(friday, 5))).toMatchObject({ ok: true, days: 4 })
    expect(await stored()).toMatchObject({ creditUsed: 1, creditLeft: 2, pending: 4 })
  })

  it("leave that starts before the grant can use it for its later days", async () => {
    await credit(2, from(friday, 30), { startsOn: from(friday, 3) })
    await normal(1)
    expect(await apply(friday, from(friday, 4))).toMatchObject({ ok: true, days: 3 })
    expect(await stored()).toMatchObject({ creditUsed: 2, creditLeft: 0 })
  })

  it("does not take extra days that leave in another year needs", async () => {
    const next = new Date(Date.UTC(today.getUTCFullYear() + 1, 0, 11))
    while ([0, 6].includes(next.getUTCDay())) next.setUTCDate(next.getUTCDate() + 1)
    const now = find(1, 1, false)
    if (now.getUTCFullYear() !== today.getUTCFullYear()) return // the last days of the year
    await credit(1, from(next, 10))
    for (const y of [today.getUTCFullYear(), next.getUTCFullYear()]) {
      await balance("emp", annual, y)
      await db.leaveBalance.updateMany({ where: { employeeId: people.emp.employeeId, leaveTypeId: annual, year: y }, data: { adjusted: -2, carried: 0 } })
    }
    expect((await apply(next)).ok).toBe(true)
    expect((await apply(now)).message).toContain(`Your leave in ${next.getUTCFullYear()} needs the extra days`)
  })

  it("warns approvers about every request that waits, and not with days that are not valid", async () => {
    if (new Set([-4, 5].map((n) => from(friday, n).getUTCFullYear())).size > 1) return // two years, two balances
    await normal(5)
    const ask = (n: number) => db.leaveRequest.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, leaveTypeId: annual, fromDate: from(friday, n), toDate: from(friday, n + 2), days: 3 } })
    await db.leaveBalance.updateMany({ where: { employeeId: people.emp.employeeId, year }, data: { pending: 3 } })
    const one = await ask(-4)
    expect((await waitingRequests(people.mgr, today))[0].note ?? "").not.toContain("Not enough")
    await ask(3)
    await db.leaveBalance.updateMany({ where: { employeeId: people.emp.employeeId, year }, data: { pending: 6 } })
    expect((await waitingRequests(people.mgr, today)).map((r) => r.note?.includes("Not enough balance"))).toEqual([true, true])
    await credit(5, day(-30), { startsOn: day(-60) }) // expired
    await db.leaveBalance.updateMany({ where: { employeeId: people.emp.employeeId, year }, data: { creditLeft: 5 } }) // still saved
    expect((await leftAfterPending(db, orgs[0].id, [one])).get(one.id)).toBe(-1)
    const { getApprovalRows } = await import("@/server/employees-people")
    as("mgr")
    expect((await getApprovalRows(orgs[0].slug, people.mgr)).filter((r) => r.kind === "Leave").map((r) => [r.safe, r.checkLabel])).toEqual([[false, "Not enough balance"], [false, "Not enough balance"]])
    await credit(5, from(friday, 5)) // valid now
    expect((await leftAfterPending(db, orgs[0].id, [one])).get(one.id)).toBe(4)
  })

  it("keeps the saved grant figures right after every decision", async () => {
    const { cancelLeave, rejectLeave, approveLeave } = await import("@/server/actions/leave")
    const { approveItem } = await import("@/server/actions/dashboard")
    await credit(2, from(friday, 5))
    await normal(0)
    const ask = async () => {
      expect((await apply(friday, from(friday, 3))).ok).toBe(true)
      expect(await stored()).toMatchObject({ creditUsed: 2, creditLeft: 0, pending: 2 })
      return (await latest()).id
    }
    let id = await ask()
    expect((await cancelLeave({ requestId: id, orgSlug: as("emp") })).ok).toBe(true)
    expect(await stored()).toMatchObject({ creditUsed: 0, creditLeft: 2, pending: 0 })
    id = await ask()
    expect((await rejectLeave({ requestId: id, reason: "Busy", orgSlug: as("mgr") })).ok).toBe(true)
    expect(await stored()).toMatchObject({ creditUsed: 0, creditLeft: 2, pending: 0 })
    for (const approve of [(r: string) => approveLeave({ requestId: r, orgSlug: as("mgr") }), (r: string) => approveItem({ kind: "Leave", id: r }, as("mgr"))]) {
      id = await ask()
      await db.leaveBalance.updateMany({ where: { employeeId: people.emp.employeeId, year }, data: { creditUsed: 0, creditLeft: 9 } }) // wrong on purpose
      expect((await approve(id)).ok).toBe(true)
      expect(await stored()).toMatchObject({ creditUsed: 2, creditLeft: 0, pending: 0, used: 2 })
      await db.leaveRequest.delete({ where: { id } })
      await db.leaveBalance.updateMany({ where: { employeeId: people.emp.employeeId, year }, data: { used: 0 } })
    }
  })

  it("a new allowance uses up-to-date grant figures", async () => {
    await credit(2, from(friday, 5))
    await normal(0)
    expect((await apply(friday, from(friday, 3))).ok).toBe(true)
    await db.leaveBalance.updateMany({ where: { employeeId: people.emp.employeeId, year }, data: { creditUsed: 0 } }) // wrong on purpose
    const { updateLeaveType } = await import("@/server/actions/leave-types")
    const input = { name: "Annual leave", code: "AL", daysAllowed: 4, isPaid: true, carryForward: true, maxCarry: null }
    expect(await updateLeaveType(as("hr"), annual, input, true)).toMatchObject({ ok: true, skipped: [] })
    expect(await stored()).toMatchObject({ allocated: 4, creditUsed: 2 })
    expect((await updateLeaveType(as("hr"), annual, { ...input, daysAllowed: 2 }, true)).ok).toBe(true)
  })

  it("the app's comp off type cannot be changed in Settings, and HR's own one is used when there is one", async () => {
    const { createLeaveType, updateLeaveType, setLeaveTypeActive } = await import("@/server/actions/leave-types")
    const { answerCompOff } = await act()
    const approve = async () => {
      const r = await db.leaveCredit.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, kind: "COMP_OFF", days: 1, startsOn: find(-1, -1, true), validUntil: day(20), reason: "x" } })
      expect((await answerCompOff(as("mgr"), r.id, null)).ok).toBe(true)
      return (await db.leaveCredit.findUniqueOrThrow({ where: { id: r.id } })).leaveTypeId!
    }
    const app = await approve()
    const input = { name: "Comp off", code: "COMPOFF", daysAllowed: 0, isPaid: true, carryForward: true, maxCarry: null }
    expect(await createLeaveType(as("hr"), input)).toMatchObject({ ok: false, message: expect.stringContaining("already uses the code") })
    expect((await updateLeaveType(as("hr"), app, { ...input, daysAllowed: 5 }, true)).ok).toBe(false)
    expect((await setLeaveTypeActive(as("hr"), app, false)).ok).toBe(false)
    expect((await grantOptions(people.hr)).types.map((t) => t.id)).not.toContain(app)

    await db.leaveCredit.deleteMany(inOrgs())
    await db.leaveBalance.deleteMany(inOrgs())
    await db.leaveType.delete({ where: { id: app } })
    const own = await db.leaveType.create({ data: { orgId: orgs[0].id, name: "Comp Off", code: "CO", daysAllowed: 0, carryForward: true } })
    expect(await approve()).toBe(own.id)
    expect((await balance("emp", own.id))!.creditLeft).toBe(1)
    // It carries days forward, but never open comp off
    expect(await balance("emp", own.id, today.getUTCFullYear() + 1)).toMatchObject({ carried: 0 })
    await db.leaveCredit.deleteMany(inOrgs())
    await db.leaveBalance.deleteMany(inOrgs())
    await db.leaveType.delete({ where: { id: own.id } })
  })

  it("leave and work from home never cover the same day", async () => {
    const { requestWfh, answerWfh, withdrawWfh } = await act()
    const { approveLeave } = await import("@/server/actions/leave")
    const { approveItem } = await import("@/server/actions/dashboard")
    await normal(5)
    const home = (a: Date, b = a) => requestWfh(as("emp"), { from: iso(a), to: iso(b), reason: "Plumber" })
    const clear = async () => {
      await db.wfhRequest.deleteMany(inOrgs())
      await db.leaveRequest.deleteMany(inOrgs())
    }
    expect((await home(friday, from(friday, 3))).ok).toBe(true)
    expect((await apply(from(friday, 3))).message).toMatch(/asked to work from home/)
    const w = await db.wfhRequest.findFirstOrThrow({ where: { employeeId: people.emp.employeeId } })
    expect((await withdrawWfh(as("emp"), w.id)).ok).toBe(true)
    expect((await apply(from(friday, 3))).ok).toBe(true)
    await clear()

    // Asked at the same moment: only one of them
    for (let i = 0; i < 5; i++) {
      as("emp")
      const both = await Promise.all([home(friday), apply(friday)])
      expect(both.filter((r) => r.ok).length).toBeLessThanOrEqual(1)
      expect((await db.wfhRequest.count(inOrgs())) + (await db.leaveRequest.count(inOrgs()))).toBe(1)
      await clear()
    }

    // Both already waiting, from before this rule: the first one approved wins
    const pair = async () => {
      await clear()
      const own = { orgId: orgs[0].id, employeeId: people.emp.employeeId, fromDate: friday, toDate: friday, days: 1 }
      return { w: (await db.wfhRequest.create({ data: { ...own, reason: "x" } })).id, l: (await db.leaveRequest.create({ data: { ...own, leaveTypeId: annual } })).id }
    }
    let p = await pair()
    expect((await answerWfh(as("mgr"), p.w, null)).ok).toBe(true)
    expect((await approveLeave({ requestId: p.l, orgSlug: as("mgr") })).message).toMatch(/Work from home is already approved/)
    expect((await approveItem({ kind: "Leave", id: p.l }, as("mgr"))).message).toMatch(/Work from home is already approved/)
    p = await pair()
    expect((await approveLeave({ requestId: p.l, orgSlug: as("mgr") })).ok).toBe(true)
    expect((await answerWfh(as("mgr"), p.w, null)).message).toMatch(/Leave is already approved/)
    expect((await answerWfh(as("mgr"), p.w, "On leave")).ok).toBe(true)
    p = await pair()
    as("mgr")
    const [a, b] = await Promise.all([approveLeave({ requestId: p.l, orgSlug: people.mgr.orgSlug }), answerWfh(people.mgr.orgSlug, p.w, null)])
    expect([a.ok, b.ok].filter(Boolean).length).toBe(1)
  })

  it("work from home that already runs can be ended from today", async () => {
    const { withdrawWfh } = await act()
    const first = find(-1, -1, false)
    const r = await db.wfhRequest.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, fromDate: first, toDate: day(3), days: 4, reason: "x", status: "APPROVED" } })
    expect((await myWfh(people.emp))[0]).toMatchObject({ canCancel: true, running: true })
    expect(await withdrawWfh(as("emp"), r.id)).toEqual({ ok: true, message: "The days from today are cancelled" })
    expect(await db.wfhRequest.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ status: "APPROVED", toDate: day(-1), days: 1 })
    expect((await withdrawWfh(as("emp"), r.id)).ok).toBe(false)
  })
})
