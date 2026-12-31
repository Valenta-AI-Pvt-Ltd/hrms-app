// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient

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
    await db.project.createMany({ data: ["Enhancement", "Alpha", "Beta"].map((name) => ({ orgId: orgs[0].id, name })) })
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
    await db.auditLog.deleteMany(w)
    await db.project.deleteMany(w)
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
    expect([w.approver, w.clients, w.projects]).toEqual(["mgr Test", ["Hood Sweeney"], ["Alpha", "Beta", "Enhancement"]])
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
    expect((await a.reviewTimesheet(slug, open!.id, false, "", open!.seen)).message).toMatch(/reason/)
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
    expect((await a.reviewTimesheet(slug, again.id, true, "", again.seen)).message).toMatch(/already handled/)
    const day = (await week("emp", yesterday)).day
    expect([day.state, day.canEdit, day.events.map((e) => `${e.action} ${e.by} ${e.note}`)]).toEqual([
      "approved", false, ["approved mgr Test Thanks", "submitted emp Test null", "sent_back mgr Test Wrong client", "submitted emp Test Please check"],
    ])
  })

  it("lets only the manager and HR decide, and never the person", async () => {
    await add(yesterday, "09:00", "12:00")
    await send(yesterday)
    const { id, updatedAt } = await db.timesheet.findFirstOrThrow({ where: { orgId: orgs[0].id, status: "submitted" } })
    const seen = updatedAt.toISOString()
    for (const k of ["emp", "far", "other"]) {
      as(k)
      expect((await (await act()).reviewTimesheet(people[k].orgSlug, id, true, "", seen)).ok, k).toBe(false)
      expect((await queue(k)).waiting, k).toEqual([])
    }
    expect((await queue("hr")).waiting.length).toBe(1)
    as("hr")
    const { approveItem } = await import("@/server/actions/dashboard")
    expect((await approveItem({ kind: "Timesheet", id, seen }, slug)).ok).toBe(true) // the Approvals page does the same
    expect(await db.timesheetEvent.count({ where: { timesheetId: id, action: "approved" } })).toBe(1)
  })

  it("never decides a version the approver did not see, on any page", async () => {
    const a = await act()
    const { approveItem, approveMany } = await import("@/server/actions/dashboard")
    const { getApprovalRows } = await import("@/server/employees-people")
    const { getEmployeesDashboard } = await import("@/server/employees-dashboard")
    await add(yesterday, "09:00", "17:00")
    await send(yesterday)
    as("mgr")
    const rowOf = async () => (await getApprovalRows(slug, {})).flatMap((r) => (r.kind === "Timesheet" ? [{ kind: r.kind, id: r.id, seen: r.seen }] : []))[0]
    const old = await rowOf()
    expect((await getEmployeesDashboard(slug, {})).approvals).toMatchObject([old])
    // HR sends it back, and it comes again with more hours
    as("hr")
    expect((await a.reviewTimesheet(slug, old.id, false, "Add the evening", old.seen)).ok).toBe(true)
    as("emp")
    await add(yesterday, "17:00", "23:00")
    await send(yesterday)
    as("mgr")
    expect((await approveItem(old, slug)).message).toMatch(/changed/)
    expect(await approveMany([old], slug)).toMatchObject({ approved: 0, failed: 1, firstError: expect.stringMatching(/changed/) })
    expect((await a.reviewTimesheet(slug, old.id, false, "Too many hours", old.seen)).message).toMatch(/changed/)
    const without = undefined as unknown as string
    expect((await a.reviewTimesheet(slug, old.id, true, "", without)).message).toMatch(/Reload/)
    expect((await approveItem({ ...old, seen: without }, slug)).ok).toBe(false)
    expect((await db.timesheet.findUniqueOrThrow({ where: { id: old.id } })).status).toBe("submitted")
    expect(await approveMany([await rowOf()], slug)).toMatchObject({ approved: 1, failed: 0 })
  })

  it("shows a day that came back in My requests, with the reason, newest change first", async () => {
    const { myRequests } = await import("@/server/my-requests")
    const days = [yesterday, iso(Date.parse(yesterday) - DAY), iso(Date.parse(yesterday) - 2 * DAY)]
    for (const d of days) { await add(d, "09:00", "10:00"); await send(d) }
    await add(iso(Date.parse(yesterday) - 3 * DAY), "09:00", "10:00") // never sent
    const s = await db.timesheet.findFirstOrThrow({ where: { employeeId: people.emp.employeeId, day: new Date(days[1]) } })
    as("mgr")
    expect((await (await act()).reviewTimesheet(slug, s.id, false, "Wrong client", s.updatedAt.toISOString())).ok).toBe(true)
    const list = async () => (await myRequests(people.emp)).map((r) => [r.href.slice(-10), r.state, r.reason])
    expect(await list()).toEqual([[days[1], "sent_back", "Wrong client"], [days[2], "waiting", null], [days[0], "waiting", null]])
    as("emp")
    await send(days[1])
    expect((await list())[0]).toEqual([days[1], "waiting", null])
  })

  describe("timers", () => {
    const timer = { project: "Alpha", task: "", billable: true }
    const clock = (day: string, time: string) => vi.setSystemTime(new Date(`${day}T${time}:00+05:30`))
    const saved = async () => (await db.timeLog.findMany({ where: { employeeId: people.emp.employeeId }, orderBy: { startedAt: "asc" } })).map((l) => [l.project, l.date.toISOString().slice(0, 10), l.minutes])
    beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }))
    afterEach(() => void vi.useRealTimers())

    it("counts a running timer when an entry is added, and the entries when a timer starts", async () => {
      const t = await logs()
      clock(yesterday, "10:00")
      expect((await t.startTimeLog(slug, timer)).ok).toBe(true)
      clock(yesterday, "11:00")
      expect((await add(yesterday, "09:00", "17:00")).message).toMatch(/running timer, started at 10:00/)
      expect((await add(yesterday, "09:00", "10:00")).ok).toBe(true)
      expect((await t.stopTimeLog(slug)).message).toBe("Saved")
      expect((await add(yesterday, "11:00", "12:00")).ok).toBe(true)
      clock(yesterday, "11:30")
      expect((await t.startTimeLog(slug, timer)).message).toMatch(/already have Enhancement until 12:00/)
      clock(yesterday, "12:00")
      expect((await t.startTimeLog(slug, timer)).ok).toBe(true)
    })

    it("stops a timer where the next entry starts, and at midnight", async () => {
      const t = await logs()
      clock(yesterday, "14:00")
      await t.startTimeLog(slug, timer)
      expect((await add(yesterday, "15:00", "16:00")).ok).toBe(true) // planned for later
      clock(yesterday, "15:30")
      expect((await t.stopTimeLog(slug)).message).toMatch(/until your next entry/)
      clock(yesterday, "23:30")
      await t.startTimeLog(slug, timer)
      clock(today, "01:30")
      expect((await add(today, "00:00", "01:00")).ok).toBe(true)
      expect((await t.startTimeLog(slug, { ...timer, project: "Beta" })).message).toMatch(/started. The timer was saved until midnight/)
      expect(await saved()).toEqual([["Alpha", yesterday, 60], ["Enhancement", yesterday, 60], ["Alpha", yesterday, 30], ["Enhancement", today, 60], ["Beta", today, null]])
    })

    it("runs on several projects at once and splits the time evenly when it stops", async () => {
      const t = await logs()
      clock(yesterday, "10:00")
      expect((await t.startTimeLog(slug, timer, ["Beta", "alpha"])).message).toMatch(/once/)
      expect((await t.startTimeLog(slug, timer, ["Gone"])).message).toMatch(/not in the project list/)
      expect((await t.startTimeLog(slug, timer, ["beta", "Enhancement"])).ok).toBe(true)
      clock(yesterday, "10:31")
      expect((await t.stopTimeLog(slug)).message).toMatch(/split evenly over 3 projects/)
      // One after another within the time, the odd minute on the first; names as in the list
      expect(await saved()).toEqual([["Alpha", yesterday, 11], ["Beta", yesterday, 10], ["Enhancement", yesterday, 10]])
      const starts = (await db.timeLog.findMany({ where: { employeeId: people.emp.employeeId }, orderBy: { startedAt: "asc" } })).map((l) => [l.startedAt!.toISOString().slice(11, 16), l.sharedWith])
      expect(starts.map((x) => x[1])).toEqual([[], [], []])
      expect(new Set(starts.map((x) => x[0])).size).toBe(3)
    })

    it("can be stopped and started again in the same minute", async () => {
      const t = await logs()
      clock(yesterday, "10:00")
      await t.startTimeLog(slug, timer)
      expect((await t.stopTimeLog(slug)).ok).toBe(true)
      expect((await t.startTimeLog(slug, { ...timer, project: "Beta" })).ok).toBe(true)
      clock(yesterday, "10:30")
      await t.stopTimeLog(slug)
      expect(await saved()).toEqual([["Alpha", yesterday, 1], ["Beta", yesterday, 29]])
    })

    it("never saves an entry over a timer that stops at the same moment", async () => {
      const t = await logs()
      for (let round = 0; round < 5; round++) {
        await clean()
        clock(yesterday, "10:00")
        await t.startTimeLog(slug, timer)
        clock(yesterday, "11:00")
        const [, entry] = await Promise.all([t.stopTimeLog(slug), add(yesterday, "10:30", "12:00")])
        expect(entry.ok).toBe(false)
        expect(await saved()).toEqual([["Alpha", yesterday, 60]])
      }
    })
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

  it("shares one block of time between several projects, one after another", async () => {
    const block = (lines: { project: string; minutes: number; billable?: boolean }[], from = "09:00", to = "13:00") =>
      act().then((a) => a.saveTimesheetBlock(slug, yesterday, { from, to, lines: lines.map((l) => ({ task: "", billable: true, ...l })) }))
    expect((await block([{ project: "Enhancement", minutes: 120 }, { project: "Alpha", minutes: 90, billable: false }])).message).toMatch(/add up to 3:30.*4:00/)
    expect((await block([{ project: "Alpha", minutes: 120 }, { project: "alpha", minutes: 120 }])).message).toMatch(/twice/)
    expect((await block([{ project: "Nowhere", minutes: 240 }])).message).toMatch(/not in the project list/)
    expect((await block([{ project: "Enhancement", minutes: 150 }, { project: "alpha", minutes: 90, billable: false }])).ok).toBe(true)
    expect((await week("emp", yesterday)).day.entries.map((e) => [e.project, e.from, e.to, e.billable])).toEqual([
      ["Enhancement", "09:00", "11:30", true], ["Alpha", "11:30", "13:00", false],
    ])
    // The whole block is checked against the day
    expect((await block([{ project: "Beta", minutes: 0 }], "12:00", "14:00")).message).toMatch(/overlaps with Alpha/)
    expect((await block([{ project: "Beta", minutes: 0 }], "13:00", "14:00")).ok).toBe(true) // one project takes the whole block
  })

  it("logs time only on projects in the list, and keeps the name an old entry has", async () => {
    await db.timeLog.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, date: new Date(yesterday), project: "Typed long ago", minutes: 60, startedAt: new Date(`${yesterday}T03:30:00Z`) } })
    const { id } = await db.timeLog.findFirstOrThrow({ where: { employeeId: people.emp.employeeId } })
    expect((await add(yesterday, "09:00", "10:00", { project: "Typed long ago", task: "Changed" }, id)).ok).toBe(true)
    expect((await add(yesterday, "10:00", "11:00", { project: "Typed long ago" })).message).toMatch(/not in the project list/)
    expect((await (await logs()).addTimeLog(slug, yesterday, 1, { project: "Gone", task: "", billable: true })).message).toMatch(/not in the project list/)
    expect((await add(yesterday, "10:00", "11:00", { project: "enhancement", client: "" })).ok).toBe(true) // written as in the list
    expect((await week("emp", yesterday)).day.entries.map((e) => e.project)).toEqual(["Typed long ago", "Enhancement"])
  })

  describe("projects", () => {
    const p = () => import("@/server/actions/projects")
    const ask = async (k: string, name: string) => { as(k); return (await p()).addTimeProject(people[k].orgSlug, { name, client: "", note: "For the new client" }) }
    afterEach(async () => {
      await db.project.deleteMany({ where: { orgId: { in: orgs.map((o) => o.id) }, name: { notIn: ["Enhancement", "Alpha", "Beta"] } } })
    })

    it("lets managers and HR add projects, and others ask their manager", async () => {
      expect((await ask("mgr", "Payroll")).message).toMatch(/Project added/)
      expect((await ask("emp", "Mobile app")).message).toMatch(/Request sent to mgr Test\. You can log time on it now/)
      expect(await db.notification.count({ where: { userId: people.mgr.userId, title: "New project to approve" } })).toBe(1)
      expect((await ask("emp", "mobile APP")).message).toMatch(/already asked/)
      expect((await ask("hr", "payroll")).message).toMatch(/already a project/)
      // Until it is approved only the one who asked can use it, and it is marked as waiting
      const mine = (await (await sheets()).myWeek(people.emp, {}))!
      expect(mine.projects).toContain("Mobile app")
      expect(mine.waiting).toEqual(["Mobile app"])
      expect(mine.canAddProjects).toBe(false)
      expect((await (await sheets()).myWeek(people.far, {}))!.projects).not.toContain("Mobile app")
      expect((await (await import("@/server/projects")).projectsPage(people.emp)).approver).toBe("mgr Test")
      const { id } = await db.project.findFirstOrThrow({ where: { orgId: orgs[0].id, name: "Mobile app" } })
      for (const k of ["emp", "far", "other"]) {
        as(k)
        expect((await (await p()).decideTimeProject(people[k].orgSlug, id, true, "")).ok, k).toBe(false)
      }
      as("mgr")
      expect((await (await p()).decideTimeProject(slug, id, false, "")).message).toMatch(/reason/)
      expect((await (await p()).decideTimeProject(slug, id, true, "")).ok).toBe(true)
      expect((await (await p()).decideTimeProject(slug, id, true, "")).message).toMatch(/already handled/)
      expect(await db.notification.count({ where: { userId: people.emp.userId, title: "Project approved" } })).toBe(1)
      expect((await (await sheets()).myWeek(people.emp, {}))!.projects).toContain("Mobile app")
      expect((await (await sheets()).myWeek(people.emp, {}))!.waiting).toEqual([])
    })

    it("lets the one who asked log time on a project that waits, marked as not approved, until it is decided", async () => {
      await ask("emp", "Pilot")
      as("emp")
      expect((await add(yesterday, "09:00", "10:00", { project: "pilot", client: "" })).ok).toBe(true)
      // Several projects at once, with their own hours
      const two = await (await logs()).addTimeLogs(slug, yesterday, [{ project: "Pilot", hours: 0.5 }, { project: "Beta", hours: 1 }], { task: "Set up", billable: true })
      expect(two.message).toBe("Saved on 2 projects")
      expect((await (await logs()).addTimeLogs(slug, yesterday, [{ project: "Beta", hours: 1 }, { project: "beta", hours: 1 }], { task: "", billable: true })).ok).toBe(false)
      as("far")
      expect((await add(yesterday, "09:00", "10:00", { project: "Pilot" })).message).toMatch(/not in the project list/)
      const notes = async () => (await week("emp", yesterday)).day.entries.map((e) => [e.project, e.projectNote?.state, e.projectNote?.text])
      expect(await notes()).toContainEqual(["Pilot", "waiting", "Asked by emp Test · waiting for mgr Test to approve"])
      expect(await notes()).toContainEqual(["Beta", "approved", ""])
      // The approver sees it in the day that was sent
      as("emp")
      expect((await send(yesterday)).ok).toBe(true)
      as("mgr")
      const open = (await queue("mgr")).open!
      expect(open.entries.filter((e) => e.projectNote?.state === "waiting").map((e) => e.project)).toEqual(["Pilot", "Pilot"])
      // Cannot be withdrawn once time is logged on it
      as("emp")
      const { id } = await db.project.findFirstOrThrow({ where: { orgId: orgs[0].id, name: "Pilot" } })
      expect((await (await p()).withdrawTimeProject(slug, id)).message).toMatch(/You logged time on Pilot/)
      as("mgr")
      expect((await (await p()).decideTimeProject(slug, id, true, "")).ok).toBe(true)
      expect(await notes()).toContainEqual(["Pilot", "approved", "Asked by emp Test · approved by mgr Test"])
      expect((await queue("mgr")).open!.entries.every((e) => e.projectNote?.state !== "waiting")).toBe(true)
    })

    it("shows requests only to the one who asked, whoever decides and HR, and closes projects", async () => {
      await ask("emp", "Secret idea")
      const { projectsPage } = await import("@/server/projects")
      const names = async (k: string) => (await projectsPage(people[k])).rows.map((r) => r.name)
      expect(await names("far")).not.toContain("Secret idea")
      expect(await names("mgr")).toContain("Secret idea")
      expect(await names("hr")).toContain("Secret idea")
      expect((await projectsPage(people.far)).canAdd).toBe(true) // the manager role
      expect((await projectsPage(people.emp)).canAdd).toBe(false)
      const alpha = await db.project.findFirstOrThrow({ where: { orgId: orgs[0].id, name: "Alpha" } })
      as("emp")
      expect((await (await p()).closeTimeProject(slug, alpha.id, true)).ok).toBe(false)
      as("mgr")
      expect((await (await p()).closeTimeProject(slug, alpha.id, true)).ok).toBe(true)
      as("emp")
      expect((await add(yesterday, "09:00", "10:00", { project: "Alpha" })).message).toMatch(/not in the project list/)
      as("mgr")
      expect((await (await p()).closeTimeProject(slug, alpha.id, false)).ok).toBe(true)
    })

    it("adds a name only once when two people add it at the same moment", async () => {
      as("mgr")
      const both = await Promise.all([(await p()).addTimeProject(slug, { name: "Twin", client: "", note: "" }), (await p()).addTimeProject(slug, { name: "twin", client: "", note: "" })])
      expect(both.map((r) => r.ok).sort()).toEqual([false, true])
      expect(await db.project.count({ where: { orgId: orgs[0].id, name: { equals: "twin", mode: "insensitive" } } })).toBe(1)
    })
  })
})
