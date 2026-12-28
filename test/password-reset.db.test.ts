// Runs only when TEST_DATABASE_URL is set and DATABASE_URL points at the same disposable database.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { PrismaClient } from "@prisma/client"
import { compare, hash } from "bcryptjs"

const url = process.env.TEST_DATABASE_URL
const enabled = Boolean(url) && process.env.DATABASE_URL === url
const db = enabled ? new PrismaClient({ datasourceUrl: url }) : (null as unknown as PrismaClient)

// Every email is kept here instead of being sent
const outbox = vi.hoisted(() => ({ mails: [] as { to: string; subject: string; html: string }[], failNext: 0, jobs: [] as Promise<unknown>[] }))
vi.mock("@/lib/mail", () => ({
  mailIsOn: () => true,
  sendMail: async (m: { to: string; subject: string; html: string }) => {
    if (outbox.failNext > 0) { outbox.failNext--; throw new Error("mail is down") }
    outbox.mails.push(m)
    return "sent"
  },
  esc: (s: string) => s,
}))
vi.mock("@/lib/rate-limit", () => ({ allowCall: () => true, clearFailures: () => {}, ipFrom: () => "203.0.113.7", clientIp: async () => "203.0.113.7" }))
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7", host: "localhost:3000" }) }))

// after() needs a running request: here the work starts at once and ask() waits for it
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => { outbox.jobs.push(fn()) } }))

// The real callbacks of lib/auth.ts, run on a token kept here in place of the browser's cookie
type Token = Record<string, unknown>
type Callbacks = { jwt: (p: { token: Token; user?: unknown }) => Promise<Token | null>; session: (p: { session: { user: Token }; token: Token }) => Promise<{ user: Token }> }
const browser = vi.hoisted(() => ({ token: null as Record<string, unknown> | null, callbacks: null as unknown }))
vi.mock("next-auth", () => ({
  default: (config: { callbacks: Callbacks }) => {
    browser.callbacks = config.callbacks
    return { handlers: {}, signIn: () => {}, signOut: () => {}, auth: async () => browser.token && config.callbacks.session({ session: { user: {} }, token: browser.token }) }
  },
}))
vi.mock("next-auth/providers/credentials", () => ({ default: (c: unknown) => c }))

const stamp = Date.now()
const email = `reset-${stamp}@example.test`
let orgId = ""
let userId = ""
const act = () => import("@/server/actions/password-reset")
/** Asks for a link and waits until the background work is finished. */
const ask = async (to: string) => {
  const res = await (await act()).requestPasswordReset(to)
  await Promise.all(outbox.jobs.splice(0))
  return res
}
const linkToken = () => /token=([a-f0-9]{64})/.exec(outbox.mails.at(-1)?.html ?? "")?.[1] ?? ""

describe.skipIf(!enabled)("Forgot password", () => {
  beforeAll(async () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://hrms.example.test"
    orgId = (await db.organization.create({ data: { name: "Reset Co", slug: `vitest-reset-${stamp}` } })).id
    userId = (await db.user.create({ data: { orgId, email, name: "Riya Test", role: "EMPLOYEE", passwordHash: await hash("old-password-123", 4) } })).id
  })
  beforeEach(() => { outbox.mails.length = 0 })
  afterAll(async () => {
    await db.passwordReset.deleteMany({ where: { userId } })
    await db.user.deleteMany({ where: { orgId } })
    await db.organization.delete({ where: { id: orgId } })
    await db.$disconnect()
  })

  it("emails a link for a known email, and gives the same answer for an unknown one", async () => {
    const known = await ask(email.toUpperCase())
    expect(known.ok).toBe(true)
    expect(outbox.mails).toHaveLength(1)
    expect(outbox.mails[0]).toMatchObject({ to: email, subject: "Reset your password" })
    expect(outbox.mails[0].html).toContain("https://hrms.example.test/reset-password?token=")
    expect(outbox.mails[0].html).toContain("Reset Co")
    // Only a hash is stored, never the token in the link
    expect(await db.passwordReset.count({ where: { userId, tokenHash: linkToken() } })).toBe(0)

    const unknown = await ask(`nobody-${stamp}@example.test`)
    expect(unknown).toEqual(known)
    expect(outbox.mails).toHaveLength(1)
  })

  it("sets the new password once, and a newer link ends the older one", async () => {
    const { resetPassword, checkResetLink } = await act()
    await ask(email)
    const first = linkToken()
    await ask(email)
    const second = linkToken()
    expect(await checkResetLink(first)).toBe(false)
    expect(await checkResetLink(second)).toBe(true)

    expect((await resetPassword(second, "short")).ok).toBe(false)
    expect(await resetPassword(second, "brand-new-pass-1")).toEqual({ ok: true })
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } })
    expect(await compare("brand-new-pass-1", user.passwordHash!)).toBe(true)

    // Used once: the same link does nothing again
    expect((await resetPassword(second, "another-pass-2")).ok).toBe(false)
    expect(await checkResetLink(second)).toBe(false)
  })

  it("refuses an expired link, a made-up one, and a disabled account", async () => {
    const { resetPassword } = await act()
    await ask(email)
    const token = linkToken()
    await db.passwordReset.updateMany({ where: { userId, usedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } })
    expect((await resetPassword(token, "brand-new-pass-3")).ok).toBe(false)
    expect((await resetPassword("f".repeat(64), "brand-new-pass-3")).ok).toBe(false)

    await db.user.update({ where: { id: userId }, data: { isActive: false } })
    outbox.mails.length = 0
    await ask(email)
    expect(outbox.mails).toHaveLength(0) // no link for a disabled account
    await db.user.update({ where: { id: userId }, data: { isActive: true } })
  })

  it("signs out sessions from before the reset, and lets a new sign-in through", async () => {
    const { requireActor } = await import("@/lib/access")
    const callbacks = browser.callbacks as Callbacks
    const signIn = async () => callbacks.jwt({ token: {}, user: await db.user.findUniqueOrThrow({ where: { id: userId } }) })

    const old = await signIn()
    browser.token = old
    expect((await requireActor(`vitest-reset-${stamp}`)).userId).toBe(userId)

    await ask(email)
    expect(await (await act()).resetPassword(linkToken(), "brand-new-pass-4")).toEqual({ ok: true })
    // Refused at once, and the token itself ends at its next check
    await expect(requireActor(`vitest-reset-${stamp}`)).rejects.toThrow("Not signed in")
    expect(await callbacks.jwt({ token: { ...old, checkedAt: 0 } })).toBeNull()

    browser.token = await signIn()
    expect((await requireActor(`vitest-reset-${stamp}`)).userId).toBe(userId)
  })

  it("still emails the other workspace when one email fails, and does not show the failure", async () => {
    const other = await db.organization.create({ data: { name: "Other Co", slug: `vitest-reset-b-${stamp}` } })
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      await db.user.create({ data: { orgId: other.id, email, name: "Riya Test", role: "EMPLOYEE", passwordHash: "x" } })
      outbox.failNext = 1
      const known = await ask(email)
      expect(outbox.mails).toHaveLength(1)
      expect(log).toHaveBeenCalledTimes(1)
      expect(known).toEqual(await ask(`nobody-${stamp}@example.test`))
    } finally {
      log.mockRestore()
      await db.user.deleteMany({ where: { orgId: other.id } }) // its reset links go with it
      await db.organization.delete({ where: { id: other.id } })
    }
  })
})
