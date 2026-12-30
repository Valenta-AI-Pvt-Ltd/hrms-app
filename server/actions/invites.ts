"use server"

import { createHash, randomBytes } from "crypto"
import { z } from "zod"
import { hash } from "bcryptjs"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { mailIsOn } from "@/lib/mail"
import { allowCall, clientIp } from "@/lib/rate-limit"
import { appUrl } from "@/lib/app-url"
import { sendEmail } from "@/server/emails"
import { findLink, ticketWhere } from "@/server/link-code"
import type { Role } from "@prisma/client"

const HR_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
const INVITE_DAYS = 7
const MIN_PASSWORD = 10
const MAX_PASSWORD = 72 // bcrypt only uses the first 72 bytes of a password

const sha = (s: string) => createHash("sha256").update(s).digest("hex")

const INVALID_LINK = "This invite link is invalid or has expired"

// Only FAILED attempts are counted. A shared office address can accept many valid invites.
// The token is 64 random hex characters, so this only has to stop a script hammering the page.
const MAX_FAILED_ACCEPTS = 30
const FAILED_WINDOW_MS = 15 * 60 * 1000

function failure(e: unknown): { ok: false; message: string } {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
    return { ok: false, message: "You do not have permission to do this" }
  console.error("[invites]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

// HR invites a person who has no password yet: emails them a one-time link, and shows it to HR as a backup.
export async function createInvite(
  orgSlug: string,
  employeeId: string
): Promise<{ ok: boolean; link?: string; message?: string }> {
  try {
    const actor = await requireActor(orgSlug, HR_ROLES)

    if (actor.sandbox) throw new UserError("People in a sandbox cannot sign in, so there is no invite link. Use “Acting as” at the top of the page to see the app as them.")

    const id = z.string().min(1).max(100).safeParse(employeeId)
    if (!id.success) throw new UserError("Employee not found")

    if (!allowCall(`invite:${actor.userId}`, 200, 60 * 60 * 1000))
      throw new UserError("Too many invites in the last hour. Try again later.")

    const emp = await unscopedPrisma.employee.findFirst({
      where: { id: id.data, orgId: actor.orgId },
      include: { user: { select: { email: true, role: true, isActive: true, passwordHash: true } } },
    })
    if (!emp) throw new UserError("Employee not found")
    if (!emp.user.isActive) throw new UserError("This account is disabled")
    if (emp.user.passwordHash) throw new UserError("This person already has a password")

    const raw = randomBytes(32).toString("hex")

    await unscopedPrisma.$transaction(async (tx) => {
      // Old unused links for this person stop working
      await tx.organizationInvite.updateMany({
        where: { orgId: actor.orgId, email: emp.user.email, usedAt: null },
        data: { expiresAt: new Date() },
      })
      await tx.organizationInvite.create({
        data: {
          orgId: actor.orgId,
          email: emp.user.email,
          role: emp.user.role,
          token: sha(raw),
          expiresAt: new Date(Date.now() + INVITE_DAYS * 86400000),
          invitedById: actor.userId,
        },
      })
    })

    const link = `${appUrl()}/invite/${raw}`
    return { ok: true, link, message: await emailInvite(actor.orgId, emp, link) }
  } catch (e) {
    return failure(e)
  }
}

/** Emails the invite and says what HR should do next. A failed email never loses the invite: HR still has the link. */
async function emailInvite(orgId: string, emp: { id: string; firstName: string; user: { email: string } }, link: string): Promise<string> {
  if (!mailIsOn()) return "The invite link is ready. Email is not set up, so please send it to them yourself."
  if (!appUrl()) return "The invite link is ready, but it was not emailed because NEXT_PUBLIC_APP_URL is not set."
  try {
    const sent = await sendEmail(orgId, "invite-link", { to: { email: emp.user.email, firstName: emp.firstName }, vars: { link, days: String(INVITE_DAYS) }, about: emp.id })
    if (sent !== "off") return `Invite emailed to ${emp.user.email}`
  } catch (e) {
    console.error("[invites] the invite email was not sent", e)
  }
  return "The invite link is ready, but the email could not be sent. Please send the link yourself, or try again later."
}

// The person opens the link, types the code we emailed and sets their password.
export async function acceptInvite(rawToken: string, password: string, ticket?: string): Promise<{ ok: boolean; message?: string }> {
  const failKey = `invite-accept-fail:${await clientIp()}`
  // Counts one failed attempt, and refuses once an address has had too many
  const failed = (): never => {
    if (!allowCall(failKey, MAX_FAILED_ACCEPTS, FAILED_WINDOW_MS)) throw new UserError("Too many attempts. Try again in a few minutes.")
    throw new UserError(INVALID_LINK)
  }

  try {
    const pw = z.string().safeParse(password)
    if (!pw.success || pw.data.length < MIN_PASSWORD)
      throw new UserError(`Password must be at least ${MIN_PASSWORD} characters`)
    if (Buffer.byteLength(pw.data, "utf8") > MAX_PASSWORD)
      throw new UserError(`Password is too long (${MAX_PASSWORD} characters at most)`)

    const found = await findLink("invite", rawToken)
    if (!found) return failed()

    const passwordHash = await hash(pw.data, 12)

    await unscopedPrisma.$transaction(async (tx) => {
      // Mark the link used first; if someone else used it at the same moment, or the code was skipped, stop
      const used = await tx.organizationInvite.updateMany({
        where: { id: found.row.id, usedAt: null, expiresAt: { gt: new Date() }, ...ticketWhere("invite", ticket) },
        data: { usedAt: new Date(), ticketHash: null },
      })
      if (used.count === 0) throw new UserError("Please enter the code from your email first. Reload the page to start again.")
      await tx.user.update({
        where: { id: found.user.id },
        data: { passwordHash, emailVerified: new Date() },
      })
    })

    return { ok: true }
  } catch (e) {
    return failure(e)
  }
}
