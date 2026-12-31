// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { mkdtemp, readdir, readFile, rm, writeFile } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient, type Role } from "@prisma/client"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = (enabled ? (new PrismaClient({ datasourceUrl: url }) as unknown) : null) as PrismaClient
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
const DAY = 86400000
const ids: Record<string, { employeeId: string; userId: string }> = {}
let org = { id: "", slug: "" }
let mailDir = ""
// A Wednesday in the past, in India time: 1 Jul 2026. IST is UTC+5:30.
const WED = Date.UTC(2026, 6, 1)
const at = (day: number, hh: number, mm = 0) => new Date(day + (hh * 60 + mm - 330) * 60000)
const date = (day: number) => new Date(day)
const run = async (now: Date) => (await import("@/server/attendance-alerts")).runAttendanceAlerts(org.id, now)
const alerts = () => db.attendanceAlert.findMany({ where: { orgId: org.id }, orderBy: [{ date: "asc" }, { kind: "asc" }] })
const noticesOf = (k: string) => db.notification.findMany({ where: { userId: ids[k].userId }, orderBy: { createdAt: "asc" } })
const mails = async () => (await readdir(mailDir).catch(() => [])).sort()

describe.skipIf(!enabled)("Attendance alerts to the reporting manager", () => {
  beforeAll(async () => {
    mailDir = await mkdtemp(path.join(tmpdir(), "hrms-mail-"))
    process.env.MAIL_DIR = mailDir
    delete process.env.SMTP_USER // save to the folder, never send real email
    org = await db.organization.create({ data: { name: "attendance-alerts", slug: `vitest-aa-${stamp}`, timezone: "Asia/Kolkata" } })
    const add = async (k: string, role: Role, manager?: string, usesAttendance = true) => {
      const u = await db.user.create({ data: { orgId: org.id, email: `${k}-aa-${stamp}@example.test`, name: k, role } })
      const e = await db.employee.create({
        data: { orgId: org.id, userId: u.id, employeeCode: `${k}-aa-${stamp}`, firstName: k, lastName: "Test", managerId: manager && ids[manager].employeeId, shiftTimings: "9:30 AM To 6:30 PM", joinDate: new Date(Date.UTC(2026, 0, 1)) },
      })
      ids[k] = { employeeId: e.id, userId: u.id }
      // A full day on the Tuesday before: this person uses attendance, and yesterday was fine
      if (usesAttendance) await db.attendanceRecord.create({ data: { orgId: org.id, employeeId: e.id, date: date(WED - DAY), checkIn: at(WED - DAY, 9, 30), checkOut: at(WED - DAY, 18, 30) } })
    }
    await add("mgr", "MANAGER")
    await add("late", "EMPLOYEE", "mgr")
    await add("early", "EMPLOYEE", "mgr")
    await add("away", "EMPLOYEE", "mgr")
    await add("never", "EMPLOYEE", "mgr", false) // does not use attendance
    await add("alone", "EMPLOYEE") // no reporting manager
    // The manager checks in, so is not alerted; early checks in and never out; away is on leave
    await db.attendanceRecord.create({ data: { orgId: org.id, employeeId: ids.mgr.employeeId, date: date(WED), checkIn: at(WED, 9, 0), checkOut: at(WED, 18, 0) } })
    await db.attendanceRecord.create({ data: { orgId: org.id, employeeId: ids.early.employeeId, date: date(WED), checkIn: at(WED, 9, 42) } })
    const type = await db.leaveType.create({ data: { orgId: org.id, name: "Casual Leave", code: "CL", daysAllowed: 12 } })
    await db.leaveRequest.create({ data: { orgId: org.id, employeeId: ids.away.employeeId, leaveTypeId: type.id, fromDate: date(WED), toDate: date(WED), days: 1, status: "APPROVED" } })
  })
  beforeEach(async () => {
    await db.attendanceAlert.deleteMany({ where: { orgId: org.id } })
    await db.notification.deleteMany({ where: { orgId: org.id } })
    for (const f of await mails()) await rm(path.join(mailDir, f))
  })
  afterAll(async () => {
    for (const t of [db.attendanceAlert, db.notification, db.attendanceRecord, db.leaveRequest, db.leaveBalance, db.leaveType]) await (t as typeof db.notification).deleteMany({ where: { orgId: org.id } })
    await db.employee.updateMany({ where: { orgId: org.id }, data: { managerId: null } })
    await db.employee.deleteMany({ where: { orgId: org.id } })
    await db.user.deleteMany({ where: { orgId: org.id } })
    await db.organization.delete({ where: { id: org.id } })
    await db.$disconnect()
    await rm(mailDir, { recursive: true, force: true })
  })

  it("waits an hour after the shift starts, then tells the manager once, in the app and by email", async () => {
    expect(await run(at(WED, 10, 29))).toEqual({ alerts: 0, emails: 0 })
    expect(await run(at(WED, 10, 30))).toEqual({ alerts: 2, emails: 1 }) // late, and alone who has no manager
    const rows = await alerts()
    expect(rows.map((r) => [r.employeeId, r.kind, r.managerId, !!r.emailedAt]).sort()).toEqual(
      [[ids.late.employeeId, "no_check_in", ids.mgr.employeeId, true], [ids.alone.employeeId, "no_check_in", null, false]].sort()
    )
    const told = await noticesOf("mgr")
    expect(told.map((n) => [n.title, n.type])).toEqual([["late Test: no check-in", "attendance"]])
    expect(told[0].body).toBe("late Test did not check in (shift starts 9:30 AM).")
    expect((await noticesOf("late")).map((n) => n.title)).toEqual(["You did not check in today"])
    expect((await noticesOf("alone")).map((n) => n.title)).toEqual(["You did not check in today"])
    const [mail] = await mails()
    expect(mail).toContain(`mgr-aa-${stamp}@example.test`)
    const html = await readFile(path.join(mailDir, mail), "utf8")
    expect(html).toContain("Subject: Attendance: late Test did not check in")
    expect(html).toContain("<b>late Test</b>")
    // Running again, or two runs at once, tells nobody again
    expect(await Promise.all([run(at(WED, 10, 45)), run(at(WED, 10, 45))])).toEqual([{ alerts: 0, emails: 0 }, { alerts: 0, emails: 0 }])
    expect(await noticesOf("mgr")).toHaveLength(1)
  })

  it("tells about a missing check-out two hours after the shift ends, and catches up the next morning", async () => {
    expect((await run(at(WED, 20, 29))).alerts).toBe(2) // only the check-ins so far
    expect(await run(at(WED, 20, 30))).toEqual({ alerts: 1, emails: 1 })
    const out = (await alerts()).find((a) => a.kind === "no_check_out")!
    expect(out.employeeId).toBe(ids.early.employeeId)
    expect((await noticesOf("mgr")).at(-1)!.body).toBe("early Test checked in at 9:42 AM but did not check out (shift ends 6:30 PM).")
    // Nothing ran that evening in another workspace: the next morning still finds it once
    await db.attendanceAlert.deleteMany({ where: { orgId: org.id } })
    expect((await run(at(WED + DAY, 8, 0))).alerts).toBe(3)
    expect((await noticesOf("early")).at(-1)!.title).toBe("You did not check out on Wed 1 Jul")
    const html = await readFile(path.join(mailDir, (await mails()).at(-1)!), "utf8")
    expect(html).toContain("Subject: Attendance: 2 people on your team did not check in or out")
  })

  it("sends an email that failed again on the next run, without telling anyone twice in the app", async () => {
    // A folder that cannot be made: saving the email fails, as when Microsoft 365 is busy
    const blocked = await mkdtemp(path.join(tmpdir(), "hrms-blocked-"))
    await writeFile(path.join(blocked, "file"), "x")
    process.env.MAIL_DIR = path.join(blocked, "file", "inside")
    try {
      expect(await run(at(WED, 10, 30))).toEqual({ alerts: 2, emails: 0 })
      expect((await alerts()).find((a) => a.employeeId === ids.late.employeeId)!.emailedAt).toBeNull()
    } finally {
      process.env.MAIL_DIR = mailDir
      await rm(blocked, { recursive: true, force: true })
    }
    expect(await run(at(WED, 10, 45))).toEqual({ alerts: 0, emails: 1 })
    expect((await alerts()).find((a) => a.employeeId === ids.late.employeeId)!.emailedAt).not.toBeNull()
    expect(await mails()).toHaveLength(1)
    expect(await noticesOf("mgr")).toHaveLength(1)
    // Sent now: the next run sends nothing
    expect(await run(at(WED, 11, 0))).toEqual({ alerts: 0, emails: 0 })
    // An alert older than yesterday is not emailed any more
    await db.attendanceAlert.updateMany({ where: { orgId: org.id }, data: { emailedAt: null } })
    await run(at(WED + 2 * DAY, 8, 0))
    const old = (await alerts()).filter((x) => x.date.getTime() === WED)
    expect(old.length).toBeGreaterThan(0)
    for (const x of old) expect(x.emailedAt).toBeNull()
  })

  it("never alerts on a weekend, on leave, or for people who do not use attendance", async () => {
    expect(await run(at(WED + 4 * DAY, 12, 0))).toEqual({ alerts: 0, emails: 0 }) // Sunday, after a Saturday
    await run(at(WED, 23, 0))
    const who = new Set((await alerts()).map((a) => a.employeeId))
    for (const k of ["mgr", "away", "never"]) expect(who.has(ids[k].employeeId)).toBe(false)
  })
})

describe("The scheduled address", () => {
  it("refuses a call without the right secret, or when no secret is set", async () => {
    const { GET } = await import("@/app/api/cron/attendance-alerts/route")
    const call = (auth?: string) => GET(new Request("http://x/api/cron/attendance-alerts", { headers: auth ? { authorization: auth } : {} }))
    delete process.env.CRON_SECRET
    expect((await call("Bearer ")).status).toBe(401)
    process.env.CRON_SECRET = "a-long-secret-for-the-test"
    expect((await call()).status).toBe(401)
    expect((await call("Bearer wrong")).status).toBe(401)
    expect((await call("Bearer a-long-secret-for-the-test-x")).status).toBe(401)
    delete process.env.CRON_SECRET
  })
})
