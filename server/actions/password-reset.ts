"use server"

import { createHash, randomBytes } from "crypto"
import { headers } from "next/headers"
import { after } from "next/server"
import { z } from "zod"
import { hash } from "bcryptjs"
import { unscopedPrisma } from "@/lib/prisma"
import { allowCall, clearFailures, clientIp } from "@/lib/rate-limit"
import { esc, mailIsOn } from "@/lib/mail"
import { sendOrgMail } from "@/lib/org-mail"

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

const emailHtml = (name: string, workspace: string, link: string) => `
<p>Hi ${esc(name)},</p>
<p>Someone asked to reset the password for your <b>${esc(workspace)}</b> account.</p>
<p><a href="${esc(link)}" style="display:inline-block;padding:10px 18px;background:#3A5A8C;color:#ffffff;border-radius:8px;text-decoration:none;font-weight:600">Set a new password</a></p>
<p>Or open this link: <a href="${esc(link)}">${esc(link)}</a></p>
<p>The link works once, for ${RESET_MINUTES} minutes. If you did not ask for it, ignore this email: your password stays the same.</p>`

/** One link per account. Each is handled on its own: a failed one is logged and does not stop the others. */
async function sendResetLinks(email: string, base: string) {
  try {
    const users = await unscopedPrisma.user.findMany({
      where: { email: { equals: email, mode: "insensitive" }, isActive: true, orgId: { not: null }, org: { is: { sandboxOfId: null } } },
      select: { id: true, orgId: true, email: true, name: true, org: { select: { name: true } }, employee: { select: { firstName: true } } },
    })
    const results = await Promise.allSettled(users.map(async (u) => {
      const raw = randomBytes(32).toString("hex")
      await unscopedPrisma.$transaction(async (tx) => {
        // Older unused links stop working
        await tx.passwordReset.updateMany({ where: { userId: u.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } })
        await tx.passwordReset.create({ data: { userId: u.id, tokenHash: sha(raw), expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000) } })
      })
      const name = u.employee?.firstName || u.name?.split(" ")[0] || "there"
      await sendOrgMail(u.orgId, { to: u.email, subject: "Reset your password", html: emailHtml(name, u.org?.name ?? "HRMS", `${base}/reset-password?token=${raw}`) })
    }))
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

/** Whether a reset link can still be used, so the page can say so before anyone types a password. */
export async function checkResetLink(rawToken: string): Promise<boolean> {
  const t = z.string().regex(/^[a-f0-9]{64}$/).safeParse(rawToken)
  if (!t.success) return false
  const r = await unscopedPrisma.passwordReset.findUnique({ where: { tokenHash: sha(t.data) }, select: { usedAt: true, expiresAt: true, user: { select: { isActive: true } } } })
  return !!r && !r.usedAt && r.expiresAt > new Date() && r.user.isActive
}

/** Sets the new password from a reset link. The link works once; every other open link of the account ends too. */
export async function resetPassword(rawToken: string, password: string): Promise<{ ok: boolean; message?: string }> {
  try {
    const failKey = `reset-fail:${await clientIp()}`
    const t = z.string().regex(/^[a-f0-9]{64}$/).safeParse(rawToken)
    if (!t.success) {
      allowCall(failKey, 30, 15 * 60 * 1000)
      return { ok: false, message: INVALID_LINK }
    }
    if (typeof password !== "string" || password.length < MIN_PASSWORD) return { ok: false, message: `Password must be at least ${MIN_PASSWORD} characters` }
    if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD) return { ok: false, message: `Password is too long (${MAX_PASSWORD} characters at most)` }
    if (!allowCall(failKey, 30, 15 * 60 * 1000)) return { ok: false, message: "Too many attempts. Try again in a few minutes." }

    const reset = await unscopedPrisma.passwordReset.findUnique({ where: { tokenHash: sha(t.data) }, include: { user: { select: { id: true, email: true, isActive: true } } } })
    if (!reset || reset.usedAt || reset.expiresAt < new Date() || !reset.user.isActive) return { ok: false, message: INVALID_LINK }

    const passwordHash = await hash(password, 12)
    await unscopedPrisma.$transaction(async (tx) => {
      // Use the link first; if it was used at the same moment, stop
      const used = await tx.passwordReset.updateMany({ where: { id: reset.id, usedAt: null }, data: { usedAt: new Date() } })
      if (used.count === 0) throw new Error("used")
      await tx.passwordReset.updateMany({ where: { userId: reset.userId, usedAt: null }, data: { expiresAt: new Date() } })
      // A new session version signs out every session of the account
      await tx.user.update({ where: { id: reset.userId }, data: { passwordHash, emailVerified: new Date(), sessionVersion: { increment: 1 } } })
    })
    clearFailures(`login:${reset.user.email.toLowerCase()}:${await clientIp()}`) // a fresh start on the sign-in page
    return { ok: true }
  } catch (e) {
    if (e instanceof Error && e.message === "used") return { ok: false, message: INVALID_LINK }
    console.error("[password-reset]", e)
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}
