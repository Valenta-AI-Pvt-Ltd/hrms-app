// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

const session = vi.hoisted(() => ({ actor: null as unknown }))
vi.mock("@/lib/access", () => {
  class AuthError extends Error {
    name = "AuthError"
  }
  return {
    AuthError,
    isAuthError: (e: unknown) => e instanceof AuthError,
    requireActor: async (slug?: string) => {
      const a = session.actor as Actor | null
      if (!a || (slug && slug !== a.orgSlug)) throw new AuthError("Not allowed")
      return a
    },
  }
})
vi.mock("@/lib/preferences", async () => {
  const { makeDisplay } = await import("@/lib/display")
  return { getDisplay: async () => makeDisplay({ timeZone: "Asia/Kolkata", dateFormat: "d MMM yyyy" } as never) }
})
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const DAY = 86400000
const people: Record<string, Actor & { employeeId: string }> = {}
const orgs: { id: string; slug: string }[] = []
const as = (k: string) => (session.actor = people[k])
const act = () => import("@/server/actions/timesheets")
const logs = () => import("@/server/actions/time-logs")
const sheets = () => import("@/server/timesheets")
const totals = () => import("@/server/work-totals")
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
let slug = ""
let today = ""
let yesterday = ""

const work = (from: string, to: string, more = {}) => ({ client: "Hood Sweeney", project: "Enhancement", task: "ROA", billable: true, isBreak: false, from, to, ...more })
const add = async (day: string, from: string, to: string, more = {}, id?: string) => (await act()).saveTimesheetEntry(slug, day, work(from, to, more), id)
const send = async (day: string) => (await act()).submitTimesheet(slug, day, "")
const week = async (k: string, day: string) => (await (await sheets()).myWeek(people[k], { day }))!
const queue = async (k: string) => (await sheets()).teamApprovals(people[k])

describe.skipIf(!enabled)("Timesheets per day", () => {
  beforeAll(async () => {
    for (const n of ["a", "b"]) orgs.push(await db.organization.create({ data: { name: n, slug: `vitest-ts-${n}-${stamp}` } }))
    slug = orgs[0].slug
    const person = async (k: string, org: number, role: Role, manager?: string) => {
      const u = await db.user.create({ data: { orgId: orgs[org].id, email: `${k}-ts-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({ data: { orgId: orgs[org].id, userId: u.id, employeeCode: `${k}-ts-${stamp}`, firstName: k, lastName: "Test", managerId: manager && people[manager].employeeId } })
      people[k] = { userId: u.id, orgId: orgs[org].id, orgSlug: orgs[org].slug, role, employeeId: e.id }
    }
    await person("hr", 0, "HR_ADMIN")
    await person("mgr", 0, "MANAGER")
    await person("emp", 0, "EMPLOYEE", "mgr")
    await person("far", 0, "MANAGER")
    await person("other", 1, "HR_ADMIN")
    today = (await week("emp", "")).today
    yesterday = iso(Date.parse(today) - DAY)
  })
  const clean = async () => {
    const w = { where: { orgId: { in: orgs.map((o) => o.id) } } }
    await db.notification.deleteMany(w)
    await db.timeLog.deleteMany(w)
    await db.timesheetEntry.deleteMany(w)
    await db.timesheet.deleteMany(w)
    await db.leaveRequest.deleteMany(w)
    await db.leaveType.deleteMany(w)
  }
  beforeEach(async () => {
    await clean()
    as("emp")
  })
  afterAll(async () => {
    await clean()
    const w = { where: { orgId: { in: orgs.map((o) => o.id) } } }
    await db.employee.updateMany({ ...w, data: { managerId: null } })
    await db.employee.deleteMany(w)
    await db.user.deleteMany(w)
    await db.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db.$disconnect()
  })

  it("adds up a day to the minute, with a break", async () => {
    await add(yesterday, "14:23", "19:25")
    await add(yesterday, "09:44", "13:38")
    expect((await add(yesterday, "13:38", "14:23", { isBreak: true, billable: true, task: "Lunch break" })).ok).toBe(true)
    const w = await week("emp", yesterday)
    const day = w.days.find((d) => d.date === yesterday)!
    expect([day.minutes, day.billable, day.state]).toEqual([581, 536, "draft"])
    expect(w.day.entries.map((e) => [e.from, e.to, e.client, e.project, e.minutes, e.billable])).toEqual([
      ["09:44", "13:38", "Hood Sweeney", "Enhancement", 234, true],
      ["13:38", "14:23", "", "Break", 45, false],
      ["14:23", "19:25", "Hood Sweeney", "Enhancement", 302, true],
    ])
    expect([w.approver, w.clients, w.projects]).toEqual(["mgr Test", ["Hood Sweeney"], ["Enhancement"]])
  })

  it("refuses wrong entries", async () => {
    await add(yesterday, "09:00", "12:00")
    for (const [from, to, more, why] of [
      ["11:59", "13:00", {}, /overlaps with Enhancement, 09:00 – 12:00/],
      ["14:00", "14:00", {}, /after the start/],
      ["", "14:00", {}, /started and ended/],
      ["14:00", "15:00", { project: " " }, /project/],
    ] as const) expect((await add(yesterday, from, to, more)).message).toMatch(why)
    expect((await add(iso(Date.parse(today) + DAY), "09:00", "10:00")).message).toMatch(/not come/)
    expect((await add("2020-01-01", "09:00", "10:00")).message).toMatch(/too long ago/)
    expect((await add(yesterday, "12:00", "00:00")).ok).toBe(true) // until midnight
  })

  it("changes and deletes only the person's own entries", async () => {
    await add(yesterday, "09:00", "12:00")
    const { id } = await db.timeLog.findFirstOrThrow({ where: { employeeId: people.emp.employeeId } })
    expect((await add(yesterday, "09:00", "11:00", { task: "Changed" }, id)).ok).toBe(true)
    expect(await db.timeLog.findUnique({ where: { id } })).toMatchObject({ minutes: 120, task: "Changed" })
    as("far")
    expect((await add(yesterday, "09:00", "10:00", {}, id)).ok).toBe(false)
    expect((await (await logs()).deleteTimeLog(slug, id)).ok).toBe(false)
    expect((await db.timeLog.findUniqueOrThrow({ where: { id } })).minutes).toBe(120)
  })

  it("locks a day when it is sent, opens it when it is sent back, and keeps the history", async () => {
    const a = await act()
    const t = await logs()
    expect((await send(yesterday)).message).toMatch(/Add your time/)
    await add(yesterday, "09:00", "12:00")
    expect((await a.submitTimesheet(slug, yesterday, "Please check")).ok).toBe(true)
    const { id } = await db.timeLog.findFirstOrThrow({ where: { employeeId: people.emp.employeeId } })
    for (const r of [await add(yesterday, "13:00", "14:00"), await add(yesterday, "09:00", "10:00", {}, id), await t.deleteTimeLog(slug, id), await t.addTimeLog(slug, yesterday, 1, { project: "X", task: "", billable: true }), await send(yesterday), await a.saveTimesheetDraft(slug, yesterday, "x")])
      expect(r.message).toMatch(/waiting for approval/)
    expect((await add(today, "00:00", "00:01")).ok).toBe(true) // other days stay open
    expect(await db.notification.count({ where: { userId: people.mgr.userId, title: "Timesheet to approve" } })).toBe(1)

    as("mgr")
    const { open } = await queue("mgr")
    expect(open).toMatchObject({ number: 1, minutes: 180, note: "Please check", work: "Enhancement · Hood Sweeney" })
    expect((await a.reviewTimesheet(slug, open!.id, false, "")).message).toMatch(/reason/)
    expect((await a.reviewTimesheet(slug, open!.id, false, "Wrong client", open!.seen)).ok).toBe(true)

    as("emp")
    expect((await week("emp", yesterday)).day).toMatchObject({ state: "sent_back", canEdit: true })
    expect((await add(yesterday, "13:00", "14:00")).ok).toBe(true)
    expect((await send(yesterday)).ok).toBe(true)
    as("mgr")
    // The first version was still on the manager's screen
    expect((await a.reviewTimesheet(slug, open!.id, true, "", open!.seen)).message).toMatch(/changed/)
    const again = (await queue("mgr")).open!
    expect([again.number, again.minutes]).toEqual([1, 240])
    expect((await a.reviewTimesheet(slug, again.id, true, "Thanks", again.seen)).ok).toBe(true)
    expect((await a.reviewTimesheet(slug, again.id, true, "")).message).toMatch(/already handled/)
    const day = (await week("emp", yesterday)).day
    expect([day.state, day.canEdit, day.events.map((e) => `${e.action} ${e.by} ${e.note}`)]).toEqual([
      "approved", false, ["approved mgr Test Thanks", "submitted emp Test null", "sent_back mgr Test Wrong client", "submitted emp Test Please check"],
    ])
  })

  it("lets only the manager and HR decide, and never the person", async () => {
    await add(yesterday, "09:00", "12:00")
    await send(yesterday)
    const { id } = await db.timesheet.findFirstOrThrow({ where: { orgId: orgs[0].id, status: "submitted" } })
    for (const k of ["emp", "far", "other"]) {
      as(k)
      expect((await (await act()).reviewTimesheet(people[k].orgSlug, id, true, "")).ok, k).toBe(false)
      expect((await queue(k)).waiting, k).toEqual([])
    }
    expect((await queue("hr")).waiting.length).toBe(1)
    as("hr")
    const { approveItem } = await import("@/server/actions/dashboard")
    expect((await approveItem("Timesheet", id, slug)).ok).toBe(true) // the Approvals page does the same
    expect(await db.timesheetEvent.count({ where: { timesheetId: id, action: "approved" } })).toBe(1)
  })

  it("does not send a day with a running timer, and starts none on a day that was sent", async () => {
    const t = await logs()
    const timer = { project: "Alpha", task: "", billable: true }
    await add(today, "00:00", "00:01")
    await t.startTimeLog(slug, timer)
    expect((await send(today)).message).toMatch(/timer is running/)
    await t.stopTimeLog(slug)
    expect((await send(today)).ok).toBe(true)
    expect((await t.startTimeLog(slug, timer)).message).toMatch(/waiting for approval/)
  })

  it("never loses or sneaks in an entry when a day is changed and sent at the same moment", async () => {
    for (let round = 0; round < 6; round++) {
      await clean()
      await add(yesterday, "09:00", "10:00")
      await Promise.all([add(yesterday, "10:00", "11:00"), send(yesterday), add(yesterday, "10:30", "11:30"), send(yesterday)])
      const sheet = await db.timesheet.findFirstOrThrow({ where: { employeeId: people.emp.employeeId, day: new Date(yesterday) } })
      const { _sum } = await db.timeLog.aggregate({ where: { employeeId: people.emp.employeeId }, _sum: { minutes: true } })
      expect([sheet.status, Math.round(sheet.totalHours * 60)]).toEqual(["submitted", _sum.minutes])
      expect(await db.timesheetEvent.count({ where: { timesheetId: sheet.id } })).toBe(1)
    }
  })

  it("gives every timesheet its own number", async () => {
    for (const k of ["emp", "far", "mgr", "hr"]) { as(k); await add(yesterday, "09:00", "10:00") }
    const { submitDay } = await sheets()
    await Promise.all(["emp", "far", "mgr", "hr"].map((k) => submitDay(people[k], yesterday, "")))
    expect((await db.timesheet.findMany({ where: { orgId: orgs[0].id } })).map((s) => s.number).sort()).toEqual([1, 2, 3, 4])
  })

  it("keeps old weekly timesheets readable, and their week closed", async () => {
    const { mondayOf } = await import("@/lib/dates")
    const weekStart = new Date(mondayOf(new Date(yesterday)).getTime() - 7 * DAY)
    const monday = iso(weekStart.getTime())
    await db.timesheet.create({
      data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, weekStart, status: "submitted", totalHours: 7.5, entries: { create: [{ orgId: orgs[0].id, date: weekStart, project: "Old", hours: 7.5 }] } },
    })
    const w = await week("emp", monday)
    expect([w.old?.hours, w.old?.rows[0].project, w.day.canEdit]).toEqual([7.5, "Old", false])
    expect((await add(monday, "09:00", "10:00")).message).toMatch(/already sent/)
    const { open } = await queue("mgr")
    expect([open?.minutes, open?.entries[0].client]).toEqual([450, "Old"])
    const { weekTotals, workBetween } = await totals()
    expect(await weekTotals(orgs[0].id, people.emp.employeeId, [weekStart])).toEqual([{ week: monday, minutes: 450, status: "submitted" }])
    expect(await workBetween(orgs[0].id, people.emp.employeeId, weekStart, new Date(today))).toEqual([{ date: monday, project: "Old", hours: 7.5, submitted: true }])
  })

  it("asks only for working days that were not sent, without leave", async () => {
    const { daysToSend } = await totals()
    const left = () => daysToSend(orgs[0].id, people.emp.employeeId, new Date(today))
    const all = await left()
    expect(all.length).toBe(5)
    await add(all[0], "09:00", "10:00")
    await send(all[0])
    const type = await db.leaveType.create({ data: { orgId: orgs[0].id, name: "Casual", code: "CL", daysAllowed: 5 } })
    const off = new Date(all[1])
    await db.leaveRequest.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, leaveTypeId: type.id, fromDate: off, toDate: off, days: 1, status: "APPROVED" } })
    expect(await left()).toEqual(all.slice(2))
  })
})
