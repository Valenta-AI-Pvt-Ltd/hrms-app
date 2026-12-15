// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { timeZoneOptions } from "@/lib/time-zones"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : null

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
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clientIp: async () => "unknown" }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const stamp = Date.now()
let me: Actor & { employeeId: string }
const USUAL = { timeZone: null, dateFormat: "d MMM yyyy" as const, language: "en", muted: [] as string[] }
const save = async (change: Record<string, unknown>) =>
  (await import("@/server/actions/preferences")).savePreferences(me.orgSlug, { ...USUAL, ...change } as never)
const load = async () => (await import("@/lib/preferences")).loadPreferences(me.userId)
const display = async () => (await import("@/lib/preferences")).getDisplay()
const titles = async () => (await db!.notification.findMany({ where: { userId: me.userId }, orderBy: { createdAt: "asc" } })).map((n) => n.title)

it("lists time zones from west to east, with today's names", () => {
  const zones = timeZoneOptions(new Date("2026-12-15T00:00:00Z"), ["Asia/Kolkata", null])
  expect(zones.find((z) => z.zone === "Asia/Kolkata")?.label).toBe("(GMT+05:30) Asia/Kolkata")
  expect(zones.find((z) => z.zone === "America/New_York")?.label).toBe("(GMT-05:00) America/New York")
  expect(zones.filter((z) => /Calcutta/.test(z.zone))).toEqual([])
  expect(new Set(zones.map((z) => z.zone)).size).toBe(zones.length)
})

describe.skipIf(!enabled)("personal preferences", () => {
  beforeAll(async () => {
    const org = await db!.organization.create({ data: { name: "p", slug: `vitest-prefs-${stamp}`, timezone: "Asia/Kolkata" } })
    const u = await db!.user.create({ data: { orgId: org.id, email: `p-${stamp}@example.test`, name: "P", role: "HR_ADMIN" } })
    const e = await db!.employee.create({ data: { orgId: org.id, userId: u.id, employeeCode: "P1", firstName: "P", lastName: "Test" } })
    me = { userId: u.id, orgId: org.id, orgSlug: org.slug, role: "HR_ADMIN", employeeId: e.id }
  })
  beforeEach(async () => {
    session.actor = me
    await db!.userPreference.deleteMany({ where: { orgId: me.orgId } })
    await db!.notification.deleteMany({ where: { orgId: me.orgId } })
  })
  afterAll(async () => {
    const where = { orgId: me.orgId }
    await db!.notification.deleteMany({ where })
    await db!.employee.deleteMany({ where })
    await db!.user.deleteMany({ where })
    await db!.organization.delete({ where: { id: me.orgId } })
    await db!.$disconnect()
  })

  it("starts with the company's time zone, and then uses the person's", async () => {
    expect(await load()).toEqual(USUAL)
    const moment = "2026-12-15T20:00:00Z"
    expect((await display()).on(moment)).toBe("16 Dec 2026")
    expect(await save({ timeZone: "America/New_York", dateFormat: "MM/dd/yyyy", language: "hi", muted: ["goal", "goal"] })).toEqual({ ok: true, message: "Saved" })
    expect(await load()).toEqual({ timeZone: "America/New_York", dateFormat: "MM/dd/yyyy", language: "hi", muted: ["goal"] })
    const d = await display()
    expect([d.on(moment), d.companyTimeZone]).toEqual(["12/15/2026", "Asia/Kolkata"])
  })

  it("refuses values that are not in the lists", async () => {
    for (const bad of [{ timeZone: "Mars/Base" }, { dateFormat: "yy" }, { language: "xx" }, { muted: ["profile"] }, { muted: ["anything"] }])
      expect((await save(bad)).ok, JSON.stringify(bad)).toBe(false)
    expect(await load()).toEqual(USUAL)
    session.actor = null
    expect((await save({})).ok).toBe(false)
  })

  it("a switched off notice is not sent; HR approvals always are", async () => {
    const { notifyEmployee, notifyHr, notifyUser } = await import("@/lib/notify")
    const { NOTICE_TYPES } = await import("@/lib/notice-types")
    await save({ muted: NOTICE_TYPES.map((t) => t.key) })
    const n = { orgId: me.orgId, body: "x" }
    for (const t of NOTICE_TYPES) await notifyEmployee({ ...n, employeeId: me.employeeId, title: t.key, type: t.key })
    await notifyUser({ ...n, userId: me.userId, title: "ticket", type: "helpdesk" })
    await notifyEmployee({ ...n, employeeId: me.employeeId, title: "Your request", type: "profile" })
    await notifyHr({ ...n, exceptUserId: "nobody", title: "To approve", type: "profile" })
    expect(await titles()).toEqual(["Your request", "To approve"])
    await save({ muted: ["goal"] })
    await notifyEmployee({ ...n, employeeId: me.employeeId, title: "Leave", type: "leave" })
    expect((await titles()).length).toBe(3)
  })

  it("the usual format is used when the preferences cannot be read", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    session.actor = { ...me, userId: undefined }
    expect((await display()).on("2026-12-15T20:00:00Z")).toBe("16 Dec 2026")
    expect(quiet).toHaveBeenCalled()
    quiet.mockRestore()
  })
})
