// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { PrismaClient } from "@prisma/client"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

const who = vi.hoisted(() => ({ userId: "", sid: "" as string | undefined }))
vi.mock("@/lib/access", () => ({ requireActor: async () => ({ userId: who.userId, orgId: "x", orgSlug: "x", role: "EMPLOYEE", employeeId: null }) }))
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: who.userId, sid: who.sid } }) }))

const stamp = Date.now()
let orgId = "", userId = "", otherUser = ""
const HOUR = 60 * 60 * 1000

describe.skipIf(!enabled)("signed-in devices", () => {
  beforeAll(async () => {
    orgId = (await db.organization.create({ data: { name: "Sign-ins", slug: `signins-${stamp}` } })).id
    userId = (await db.user.create({ data: { orgId, email: `me-${stamp}@x.test`, role: "EMPLOYEE" } })).id
    otherUser = (await db.user.create({ data: { orgId, email: `you-${stamp}@x.test`, role: "EMPLOYEE" } })).id
    who.userId = userId
  })
  afterAll(async () => {
    if (!enabled) return
    await db.user.deleteMany({ where: { orgId } })
    await db.organization.delete({ where: { id: orgId } })
    await db.$disconnect()
  })

  it("a sign-in works until it is signed out, on that device only", async () => {
    const { openSignIn, signInIsLive, closeSignIn } = await import("@/lib/sign-in-sessions")
    const laptop = await openSignIn(userId, "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36")
    const phone = await openSignIn(userId, "Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36")
    expect(await signInIsLive(laptop, userId)).toBe(true)
    expect(await signInIsLive(laptop, otherUser)).toBe(false) // a row belongs to one person
    expect(await signInIsLive(undefined, userId)).toBe(false) // a cookie from before this change
    await closeSignIn(laptop, userId)
    expect(await signInIsLive(laptop, userId)).toBe(false)
    expect(await signInIsLive(phone, userId)).toBe(true)
  })

  it("ends after 12 hours without use, and 7 days after signing in", async () => {
    const { openSignIn, signInIsLive } = await import("@/lib/sign-in-sessions")
    const idle = await openSignIn(userId, null)
    await db.signInSession.update({ where: { id: idle }, data: { lastSeenAt: new Date(Date.now() - 13 * HOUR) } })
    expect(await signInIsLive(idle, userId)).toBe(false)
    const old = await openSignIn(userId, null)
    await db.signInSession.update({ where: { id: old }, data: { createdAt: new Date(Date.now() - 8 * 24 * HOUR) } })
    expect(await signInIsLive(old, userId)).toBe(false)
    // A new sign-in clears the rows that ended
    await openSignIn(userId, null)
    expect(await db.signInSession.count({ where: { id: { in: [idle, old] } } })).toBe(0)
  })

  it("lists the devices, signs out one or all the others, never this one", async () => {
    await db.signInSession.deleteMany({ where: { userId } })
    const { openSignIn, mySignIns, signInIsLive } = await import("@/lib/sign-in-sessions")
    const { signOutDevice, signOutOtherDevices } = await import("@/server/actions/account")
    const here = await openSignIn(userId, "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36")
    const a = await openSignIn(userId, "Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36")
    const b = await openSignIn(userId, null)
    const theirs = await openSignIn(otherUser, null)
    who.sid = here
    const list = await mySignIns(userId, here)
    expect(list).toHaveLength(3)
    expect(list.find((d) => d.current)).toMatchObject({ id: here, device: "Chrome on Windows" })
    expect(await signOutDevice("x", here)).toMatchObject({ ok: false }) // this device uses Sign out
    expect(await signOutDevice("x", theirs)).toMatchObject({ ok: false }) // not mine
    expect(await signInIsLive(theirs, otherUser)).toBe(true)
    expect(await signOutDevice("x", a)).toMatchObject({ ok: true })
    expect(await signOutOtherDevices("x")).toMatchObject({ ok: true, message: "1 other device is signed out" })
    expect((await mySignIns(userId, here)).map((d) => d.id)).toEqual([here])
    expect(await signInIsLive(b, userId)).toBe(false)
  })

  it("is removed with the person", async () => {
    const { openSignIn } = await import("@/lib/sign-in-sessions")
    const gone = (await db.user.create({ data: { orgId, email: `gone-${stamp}@x.test`, role: "EMPLOYEE" } })).id
    const s = await openSignIn(gone, null)
    await db.user.delete({ where: { id: gone } })
    expect(await db.signInSession.count({ where: { id: s } })).toBe(0)
  })
})
