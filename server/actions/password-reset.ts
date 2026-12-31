"use server"

import { createHash, randomBytes } from "crypto"
import { headers } from "next/headers"
import { after } from "next/server"
import { z } from "zod"
import { hash } from "bcryptjs"
import { unscopedPrisma } from "@/lib/prisma"
import { allowCall, clearFailures, clientIp, unlockAccount } from "@/lib/rate-limit"
import { isAuthError, requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { mailIsOn } from "@/lib/mail"
import { sendEmail } from "@/server/emails"
import { findLink, ticketWhere } from "@/server/link-code"

const RESET_MINUTES = 30
const MIN_PASSWORD = 10 // the same rules as signing up and accepting an invite
const MAX_PASSWORD = 72 // bcrypt only uses the first 72 bytes of a password
const INVALID_LINK = "This reset link is invalid or has expired. Ask for a new one."

// Always the same answer, so the form never tells anyone which emails have an account
const SENT = "If an account uses that email, a link to set a new password is on its way. It works for 30 minutes."

const sha = (s: string) => createHash("sha256").update(s).digest("hex")

/**
 * The site's address for the link. Production uses NEXT_PUBLIC_APP_URL (or AUTH_URL) only, never the
 * request's Host header, which a caller could set to send people a link to another site.
 */
async function siteUrl(): Promise<string | null> {
  const fixed = (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "").replace(/\/+$/, "")
  if (fixed) return fixed
  if (process.env.NODE_ENV === "production") return null
  const h = await headers()
  const host = h.get("host")
  return host ? `${h.get("x-forwarded-proto") ?? "http"}://${host}` : null
}

type Account = { id: string; orgId: string | null; email: string; name: string | null; employee: { firstName: string } | null }
const ACCOUNT = { id: true, orgId: true, email: true, name: true, employee: { select: { firstName: true } } } as const

/** Makes a new link for one account, ends its older ones, and emails it. */
async function sendResetLink(u: Account, base: string) {
  const raw = randomBytes(32).toString("hex")
  await unscopedPrisma.$transaction(async (tx) => {
    // Older unused links stop working
    await tx.passwordReset.updateMany({ where: { userId: u.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } })
    await tx.passwordReset.create({ data: { userId: u.id, tokenHash: sha(raw), expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000) } })
  })
  return sendEmail(u.orgId!, "reset-link", {
    to: { email: u.email, firstName: u.employee?.firstName || u.name?.split(" ")[0] || "there" },
    vars: { link: `${base}/reset-password?token=${raw}`, minutes: String(RESET_MINUTES) },
  })
}

/** One link per account. Each is handled on its own: a failed one is logged and does not stop the others. */
async function sendResetLinks(email: string, base: string) {
  try {
    const users = await unscopedPrisma.user.findMany({
      where: { email: { equals: email, mode: "insensitive" }, isActive: true, orgId: { not: null }, org: { is: { sandboxOfId: null } } },
      select: ACCOUNT,
    })
    const results = await Promise.allSettled(users.map((u) => sendResetLink(u, base)))
    for (const r of results) if (r.status === "rejected") console.error("[password-reset] a reset link could not be sent", r.reason)
  } catch (e) {
    console.error("[password-reset]", e)
  }
}

/**
 * Forgot password: emails a one-time link to every active account with this email (one per workspace,
 * since the same address can belong to more than one company). The answer is the same whether or not an
 * account exists. Limited per address and per email so it cannot be used to flood someone's inbox.
 */
export async function requestPasswordReset(rawEmail: string): Promise<{ ok: boolean; message: string }> {
  try {
    const parsed = z.string().trim().toLowerCase().email().max(254).safeParse(rawEmail)
    if (!parsed.success) return { ok: false, message: "Enter a valid email address" }
    const email = parsed.data

    const ip = await clientIp()
    if (!allowCall(`reset-ip:${ip}`, 10, 15 * 60 * 1000)) return { ok: false, message: "Too many requests. Try again in a few minutes." }
    if (!allowCall(`reset-email:${email}`, 3, 15 * 60 * 1000)) return { ok: true, message: SENT } // quietly: no more emails for now

    if (!mailIsOn()) {
      console.error("[password-reset] no mailer configured; a reset link could not be sent")
      return { ok: false, message: "Password reset by email is not set up yet. Please contact your HR admin." }
    }
    const base = await siteUrl()
    if (!base) {
      console.error("[password-reset] NEXT_PUBLIC_APP_URL is not set; a reset link could not be made")
      return { ok: false, message: "Password reset is not available right now. Please contact your HR admin." }
    }

    // Looked up and sent after the answer, so neither its timing nor a mail error shows who has an account
    after(() => sendResetLinks(email, base))
    return { ok: true, message: SENT }
  } catch (e) {
    console.error("[password-reset]", e)
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}

/** HR sends a reset link to an employee who already has a password. Only the employee sees the link. */
export async function sendResetFor(orgSlug: string, employeeId: string): Promise<{ ok: boolean; message: string }> {
  try {
    const actor = await requireActor(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"])
    if (actor.sandbox) throw new UserError("People in a sandbox cannot sign in, so there is no password to reset.")
    const u = await unscopedPrisma.user.findFirst({ where: { orgId: actor.orgId, employee: { is: { id: String(employeeId) } } }, select: { ...ACCOUNT, isActive: true, passwordHash: true } })
    if (!u) throw new UserError("Employee not found")
    if (!u.isActive) throw new UserError("This account is disabled")
    if (!u.passwordHash) throw new UserError("This person has no password yet. Send an invite instead.")
    const base = await siteUrl()
    if (!mailIsOn() || !base) throw new UserError("Email is not set up yet, so a reset link cannot be sent.")
    if (!allowCall(`reset-hr:${actor.userId}`, 60, 60 * 60 * 1000) || !allowCall(`reset-email:${u.email.toLowerCase()}`, 3, 15 * 60 * 1000))
      throw new UserError("Too many reset emails. Try again in a few minutes.")
    await sendResetLink(u, base)
    return { ok: true, message: `Reset link emailed to ${u.email}. It works for ${RESET_MINUTES} minutes.` }
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message }
    if (isAuthError(e)) return { ok: false, message: "You do not have permission to do this" }
    console.error("[password-reset]", e)
    return { ok: false, message: "The email could not be sent. Please try again in a few minutes." }
  }
}

/** Sets the new password from a reset link, after the emailed code. The link works once; every other open link of the account ends too. */
export async function resetPassword(rawToken: string, password: string, ticket?: string): Promise<{ ok: boolean; message?: string }> {
  try {
    const failKey = `reset-fail:${await clientIp()}`
    if (typeof password !== "string" || password.length < MIN_PASSWORD) return { ok: false, message: `Password must be at least ${MIN_PASSWORD} characters` }
    if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD) return { ok: false, message: `Password is too long (${MAX_PASSWORD} characters at most)` }
    if (!allowCall(failKey, 30, 15 * 60 * 1000)) return { ok: false, message: "Too many attempts. Try again in a few minutes." }

    const reset = await findLink("reset", rawToken)
    if (!reset) return { ok: false, message: INVALID_LINK }

    const passwordHash = await hash(password, 12)
    await unscopedPrisma.$transaction(async (tx) => {
      // Use the link first; if it was used at the same moment, or the code was skipped, stop
      const used = await tx.passwordReset.updateMany({ where: { id: reset.row.id, usedAt: null, expiresAt: { gt: new Date() }, ...ticketWhere("reset", ticket) }, data: { usedAt: new Date(), ticketHash: null } })
      if (used.count === 0) throw new Error("used")
      await tx.passwordReset.updateMany({ where: { userId: reset.user.id, usedAt: null }, data: { expiresAt: new Date() } })
      // A new session version signs out every session of the account
      await tx.user.update({ where: { id: reset.user.id }, data: { passwordHash, emailVerified: new Date(), sessionVersion: { increment: 1 } } })
      await tx.signInSession.deleteMany({ where: { userId: reset.user.id } }) // and no signed-in device is left
    })
    clearFailures(`login:${reset.user.email.toLowerCase()}:${await clientIp()}`) // a fresh start on the sign-in page
    unlockAccount(reset.user.email)
    return { ok: true }
  } catch (e) {
    if (e instanceof Error && e.message === "used") return { ok: false, message: "Please enter the code from your email first. Reload the page to start again." }
    console.error("[password-reset]", e)
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}
