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
const feeds = () => import("@/server/actions/feeds")
const logs = () => import("@/server/actions/time-logs")
const jobs = () => import("@/server/actions/jobs")
const iso = (d: Date) => d.toISOString().slice(0, 10)

describe.skipIf(!enabled)("Home tabs", () => {
  beforeAll(async () => {
    for (const n of ["a", "b"]) orgs.push(await db.organization.create({ data: { name: n, slug: `vitest-tabs-${n}-${stamp}` } }))
    const dept = async (name: string) => (await db.department.create({ data: { orgId: orgs[0].id, name, code: name } })).id
    const [sales, it_] = [await dept("Sales"), await dept("IT")]
    const add = async (k: string, org: number, role: Role, departmentId: string | null, manager?: string) => {
      const u = await db.user.create({ data: { orgId: orgs[org].id, email: `${k}-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({
        data: { orgId: orgs[org].id, userId: u.id, employeeCode: `${k}-${stamp}`, firstName: k, lastName: "Test", departmentId, managerId: manager && people[manager].employeeId, dateOfBirth: new Date("1992-02-29"), joinDate: new Date("2020-03-02") },
      })
      people[k] = { userId: u.id, orgId: orgs[org].id, orgSlug: orgs[org].slug, role, employeeId: e.id }
    }
    await add("hr", 0, "HR_ADMIN", null)
    await add("mgr", 0, "MANAGER", sales)
    await add("emp", 0, "EMPLOYEE", sales, "mgr")
    await add("far", 0, "EMPLOYEE", it_)
    await add("other", 1, "HR_ADMIN", null)
  })
  beforeEach(async () => {
    const w = { where: { orgId: { in: orgs.map((o) => o.id) } } }
    for (const t of [db.feedPost, db.recognition, db.notification, db.timeLog, db.workJob, db.timesheetEntry, db.timesheet, db.leaveRequest]) await (t as typeof db.feedPost).deleteMany(w as never)
  })
  afterAll(async () => {
    const w = { where: { orgId: { in: orgs.map((o) => o.id) } } }
    for (const t of [db.feedPost, db.recognition, db.notification, db.timeLog, db.workJob, db.timesheetEntry, db.timesheet, db.leaveRequest, db.leaveType, db.auditLog]) await (t as typeof db.feedPost).deleteMany(w as never)
    await db.employee.updateMany({ ...w, data: { managerId: null } })
    await db.employee.deleteMany(w)
    await db.department.deleteMany(w)
    await db.user.deleteMany(w)
    await db.organization.deleteMany({ where: { id: { in: orgs.map((o) => o.id) } } })
    await db.$disconnect()
  })
  const seen = async (k: string) => (await (await import("@/server/feeds")).feedRows(people[k], 20)).posts

  it("shows a department post only to that department, its author and HR", async () => {
    const f = await feeds()
    as("emp")
    expect((await f.postToFeed(people.emp.orgSlug, "only sales", true)).ok).toBe(true)
    for (const [k, n] of [["emp", 1], ["mgr", 1], ["hr", 1], ["far", 0], ["other", 0]] as const) expect((await seen(k)).length, k).toBe(n)
    const id = (await seen("emp"))[0].id
    as("far")
    expect((await f.commentOnPost(people.far.orgSlug, id, "hi")).ok).toBe(false)
    expect((await f.likePost(people.far.orgSlug, id, true)).ok).toBe(false)
    expect((await f.deleteFromFeed(people.far.orgSlug, "post", id)).ok).toBe(false)
    as("other")
    expect((await f.deleteFromFeed(people.other.orgSlug, "post", id)).ok).toBe(false)
    expect(await db.feedPost.count({ where: { id } })).toBe(1)
  })

  it("likes once, tells the author about a comment, and lets HR remove a post with an audit entry", async () => {
    const f = await feeds()
    as("hr")
    expect((await f.postToFeed(people.hr.orgSlug, "x", true)).message).toMatch(/no department/)
    expect((await f.postToFeed(people.hr.orgSlug, "   ", false)).ok).toBe(false)
    as("emp")
    await f.postToFeed(people.emp.orgSlug, "hello", false)
    const id = (await seen("far"))[0].id
    as("far")
    await f.likePost(people.far.orgSlug, id, true)
    await f.likePost(people.far.orgSlug, id, true)
    await f.commentOnPost(people.far.orgSlug, id, "welcome")
    const [p] = await seen("far")
    expect([p.likes, p.liked, p.comments.length, p.canDelete]).toEqual([1, true, 1, false])
    expect(await db.notification.count({ where: { userId: people.emp.userId, type: "feed" } })).toBe(1)
    as("hr")
    expect((await f.deleteFromFeed(people.hr.orgSlug, "post", id)).ok).toBe(true)
    const entry = await db.auditLog.findFirstOrThrow({ where: { orgId: people.hr.orgId, action: "feed.removed" } })
    expect(JSON.stringify(entry)).not.toContain("hello")
    expect(await db.feedComment.count({ where: { postId: id } })).toBe(0)
  })

  it("keeps feedback between the two people", async () => {
    const f = await feeds()
    const { feedbackRows } = await import("@/server/feedback")
    as("emp")
    const send = (toId: string, kind = "appreciation") => f.sendFeedback(people.emp.orgSlug, { toId, kind, message: "SECRET" })
    expect((await send(people.emp.employeeId)).ok).toBe(false)
    expect((await send(people.other.employeeId)).ok).toBe(false)
    expect((await send(people.far.employeeId, "x")).ok).toBe(false)
    expect((await send(people.far.employeeId)).ok).toBe(true)
    expect((await feedbackRows(people.far)).received.length).toBe(1)
    expect((await feedbackRows(people.emp)).given.length).toBe(1)
    for (const k of ["hr", "mgr"]) expect(await feedbackRows(people[k])).toEqual({ received: [], given: [] })
    expect(JSON.stringify(await db.notification.findMany({ where: { userId: people.far.userId } }))).not.toContain("SECRET")
    const { id } = await db.recognition.findFirstOrThrow({ where: { orgId: people.emp.orgId } })
    as("far")
    expect((await f.deleteFeedback(people.far.orgSlug, id)).ok).toBe(false)
    as("emp")
    expect((await f.deleteFeedback(people.emp.orgSlug, id)).ok).toBe(true)
  })

  const job = (members: string[], more = {}) => ({ name: "Website", description: "", estimatedHours: 10, startDate: "2026-12-01", endDate: "2026-12-31", members: members.map((m) => people[m].employeeId), ...more })
  it("lets HR and managers make jobs, managers only for their own team", async () => {
    const j = await jobs()
    const { jobRows } = await import("@/server/jobs")
    const save = (k: string, input: object, id: string | null = null) => (as(k), j.saveWorkJob(people[k].orgSlug, id, input))
    expect((await save("emp", job(["emp"]))).ok).toBe(false)
    expect((await save("mgr", job(["emp", "far"]))).ok).toBe(false)
    expect((await save("mgr", job(["emp"], { endDate: "2026-11-01" }))).message).toMatch(/end date/)
    expect((await save("mgr", job(["emp"], { startDate: "2026-02-31" }))).message).toMatch(/valid date/)
    expect((await save("hr", job(["other"]))).ok).toBe(false)
    expect((await save("mgr", job(["emp"]))).ok).toBe(true)
    expect((await save("hr", job(["far"], { name: "website" }))).message).toMatch(/already/)
    const [row] = await jobRows(people.emp)
    expect([row.mine, row.canEdit]).toEqual([true, false])
    expect((await jobRows(people.far)).length + (await jobRows(people.other)).length).toBe(0)
    expect(await db.notification.count({ where: { userId: people.emp.userId, type: "job" } })).toBe(1)
    as("emp")
    expect((await j.deleteWorkJob(people.emp.orgSlug, row.id)).ok).toBe(false)
    expect((await j.markJobDone(people.emp.orgSlug, row.id, true)).ok).toBe(false)
    as("other")
    expect((await j.deleteWorkJob(people.other.orgSlug, row.id)).ok).toBe(false)
    // Time on the job counts for it, and then it can only be marked as done
    as("emp")
    const { timeLogData } = await import("@/server/time-logs")
    const today = (await timeLogData(people.emp, {}))!.today
    expect((await (await logs()).addTimeLog(people.emp.orgSlug, today, 1.5, { project: "WEBSITE", task: "", billable: true })).ok).toBe(true)
    expect((await jobRows(people.mgr))[0].allMinutes).toBe(90)
    as("mgr")
    expect((await j.deleteWorkJob(people.mgr.orgSlug, row.id)).message).toMatch(/done/)
    expect((await j.markJobDone(people.mgr.orgSlug, row.id, true)).ok).toBe(true)
  })

  const work = { project: "Alpha", task: "", billable: true }
  it("runs one timer at a time and saves what it stops", async () => {
    const t = await logs()
    const slug = people.emp.orgSlug
    as("emp")
    expect((await t.stopTimeLog(slug)).ok).toBe(false)
    expect((await t.startTimeLog(slug, { ...work, project: " " })).ok).toBe(false)
    await t.startTimeLog(slug, work)
    await Promise.all([t.startTimeLog(slug, { ...work, project: "Beta" }), t.startTimeLog(slug, { ...work, project: "Gamma" })])
    const all = await db.timeLog.findMany({ where: { employeeId: people.emp.employeeId } })
    expect(all.filter((l) => l.minutes === null).length).toBe(1)
    expect(all.filter((l) => l.runningFor).length).toBe(1)
    expect((await t.stopTimeLog(slug)).ok).toBe(true)
    expect(await db.timeLog.count({ where: { employeeId: people.emp.employeeId, minutes: null } })).toBe(0)
    as("mgr")
    expect((await t.deleteTimeLog(slug, all[0].id)).ok).toBe(false)
  })

  it("adds a week to the timesheet once, and not to one that was sent", async () => {
    const t = await logs()
    const slug = people.emp.orgSlug
    as("emp")
    const { timeLogData } = await import("@/server/time-logs")
    const today = (await timeLogData(people.emp, {}))!.today
    expect((await t.logsToTimesheet(slug, today)).ok).toBe(false)
    expect((await t.addTimeLog(slug, iso(new Date(Date.parse(today) + DAY)), 1, work)).ok).toBe(false)
    expect((await t.addTimeLog(slug, "2020-01-01", 1, work)).ok).toBe(false)
    expect((await t.addTimeLog(slug, today, 25, work)).ok).toBe(false)
    await t.addTimeLog(slug, today, 20, work)
    expect((await t.addTimeLog(slug, today, 5, work)).message).toMatch(/24 hours/)
    for (let i = 0; i < 2; i++) expect((await t.logsToTimesheet(slug, today)).ok).toBe(true)
    const sheet = await db.timesheet.findFirstOrThrow({ where: { employeeId: people.emp.employeeId }, include: { entries: true } })
    expect([sheet.totalHours, sheet.entries.length, sheet.status]).toEqual([20, 1, "draft"])
    await db.timesheet.update({ where: { id: sheet.id }, data: { status: "submitted" } })
    expect((await t.logsToTimesheet(slug, today)).message).toMatch(/already submitted/)
  })

  it("never counts hours twice when a timesheet is changed twice at the same moment", async () => {
    const t = await logs()
    const { saveTimesheet } = await import("@/server/actions/timesheets")
    const { timeLogData } = await import("@/server/time-logs")
    const { mondayOf } = await import("@/lib/dates")
    const slug = people.emp.orgSlug
    as("emp")
    const today = (await timeLogData(people.emp, {}))!.today
    const monday = iso(mondayOf(new Date(today)))
    await t.addTimeLog(slug, today, 3, work)
    const hours = [0, 1, 2, 3, 4, 5, 6].map((i) => (iso(new Date(Date.parse(monday) + i * DAY)) === today ? 2 : 0))
    for (let round = 0; round < 8; round++) {
      await db.timesheetEntry.deleteMany({ where: { orgId: orgs[0].id } })
      await db.timesheet.deleteMany({ where: { orgId: orgs[0].id } })
      const submit = round % 2 === 1
      const typed = [{ project: "Beta", hours }]
      const done = await Promise.all([t.logsToTimesheet(slug, today), saveTimesheet(slug, monday, typed, submit), t.logsToTimesheet(slug, today), saveTimesheet(slug, monday, typed, submit)])
      const sheet = await db.timesheet.findFirstOrThrow({ where: { employeeId: people.emp.employeeId }, include: { entries: true } })
      const names = sheet.entries.map((e) => e.project)
      expect(new Set(names).size, names.join()).toBe(names.length)
      expect(sheet.totalHours).toBe(sheet.entries.reduce((a, e) => a + e.hours, 0))
      if (submit) {
        expect([done[1].ok, done[3].ok].filter(Boolean).length).toBe(1)
        expect([sheet.status, names]).toEqual(["submitted", ["Beta"]])
      } else expect(done.every((r) => r.ok), JSON.stringify(done)).toBe(true)
    }
  })

  it("a timer left running gets only what is left of its day", async () => {
    const t = await logs()
    const slug = people.emp.orgSlug
    as("emp")
    const { timeLogData } = await import("@/server/time-logs")
    const today = (await timeLogData(people.emp, {}))!.today
    await t.addTimeLog(slug, today, 23, work)
    const forgotten = async () => {
      await t.startTimeLog(slug, work)
      const where = { runningFor: people.emp.employeeId }
      const { id } = await db.timeLog.update({ where, data: { startedAt: new Date(Date.now() - 10 * 3600000) } })
      expect((await t.stopTimeLog(slug)).ok).toBe(true)
      return (await db.timeLog.findUniqueOrThrow({ where: { id } })).minutes
    }
    expect(await forgotten()).toBe(60)
    expect(await forgotten()).toBe(0)
    expect((await t.logsToTimesheet(slug, today)).ok).toBe(true)
    expect((await db.timesheet.findFirstOrThrow({ where: { employeeId: people.emp.employeeId } })).totalHours).toBe(24)
  })

  it("shows others' leave only to people near them, without type or reason", async () => {
    const { calendarMonth, monthOf } = await import("@/server/calendar")
    const type = await db.leaveType.create({ data: { orgId: orgs[0].id, name: "SECRET-TYPE", code: "S", daysAllowed: 5 } })
    const at = new Date("2027-03-03")
    const leave = (k: string, status: "APPROVED" | "PENDING") => ({ orgId: orgs[0].id, employeeId: people[k].employeeId, leaveTypeId: type.id, fromDate: at, toDate: at, days: 1, status, reason: "SECRET" })
    await db.leaveRequest.createMany({ data: [leave("emp", "APPROVED"), leave("far", "PENDING")] })
    const month = (k: string) => calendarMonth(people[k], "2027-03", new Date("2026-12-16"))
    const away = async (k: string) => (await month(k)).events.filter((e) => e.kind === "away").map((e) => e.title)
    expect(await away("mgr")).toEqual(["emp Test"])
    expect(await away("hr")).toEqual(["emp Test"]) // far is only waiting
    expect(await away("far")).toEqual([])
    expect(await away("other")).toEqual([])
    expect(JSON.stringify(await month("mgr"))).not.toContain("SECRET")
    expect((await month("emp")).events.find((e) => e.kind === "leave")?.note).toBe("Approved")
    // Born 29 February: shown on 1 March. Joined 2 March 2020: 7 years.
    const ev = (await month("emp")).events
    expect(ev.filter((e) => e.kind === "birthday").every((e) => e.date === "2027-03-01")).toBe(true)
    expect(JSON.stringify(ev)).not.toContain("1992")
    expect(ev.find((e) => e.kind === "anniversary")).toMatchObject({ date: "2027-03-02", note: "7 years at work" })
    expect([monthOf("2026-13", at), monthOf("1999-01", at), monthOf("2027-05", at)]).toEqual(["2027-03", "2027-03", "2027-05"])
  })

  it("lists only the person's own requests", async () => {
    const { myRequests } = await import("@/server/my-requests")
    await db.timesheet.create({ data: { orgId: orgs[0].id, employeeId: people.emp.employeeId, weekStart: new Date("2026-12-07"), status: "submitted", totalHours: 40 } })
    expect((await myRequests(people.emp)).map((r) => [r.what, r.state])).toEqual([["Timesheet", "waiting"]])
    expect(await myRequests(people.mgr)).toEqual([])
  })
})
