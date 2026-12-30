"use server"

import { createHash, randomBytes } from "crypto"
import { z } from "zod"
import { hash } from "bcryptjs"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { allowCall, clientIp } from "@/lib/rate-limit"
import { revalidatePath } from "next/cache"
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

// An error whose message is safe and useful to show to the user
class UserError extends Error {}

function failure(e: unknown): { ok: false; message: string } {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
    return { ok: false, message: "You do not have permission to do this" }
  console.error("[invites]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

// HR creates a one-time link for a person who has no password yet.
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

    const base = process.env.NEXT_PUBLIC_APP_URL ?? ""
    return { ok: true, link: `${base}/invite/${raw}` }
  } catch (e) {
    return failure(e)
  }
}

// The person opens the link and sets their password.
export async function acceptInvite(
  rawToken: string,
  password: string
): Promise<{ ok: boolean; message?: string }> {
  const failKey = `invite-accept-fail:${await clientIp()}`
  // Counts one failed attempt, and refuses once an address has had too many
  const failed = (message: string): never => {
    allowCall(failKey, MAX_FAILED_ACCEPTS, FAILED_WINDOW_MS)
    throw new UserError(message)
  }

  try {
    const token = z.string().min(20).max(200).safeParse(rawToken)
    if (!token.success) return failed(INVALID_LINK)

    const pw = z.string().safeParse(password)
    if (!pw.success || pw.data.length < MIN_PASSWORD)
      throw new UserError(`Password must be at least ${MIN_PASSWORD} characters`)
    if (Buffer.byteLength(pw.data, "utf8") > MAX_PASSWORD)
      throw new UserError(`Password is too long (${MAX_PASSWORD} characters at most)`)

    const invite = await unscopedPrisma.organizationInvite.findUnique({
      where: { token: sha(token.data) },
    })
    if (!invite || invite.usedAt || invite.expiresAt < new Date()) return failed(INVALID_LINK)

    const user = await unscopedPrisma.user.findFirst({
      where: { orgId: invite.orgId, email: invite.email, org: { is: { sandboxOfId: null } } },
    })
    if (!user || !user.isActive || user.passwordHash) return failed(INVALID_LINK)

    const passwordHash = await hash(pw.data, 12)

    await unscopedPrisma.$transaction(async (tx) => {
      // Mark the link used first; if someone else used it at the same moment, stop
      const used = await tx.organizationInvite.updateMany({
        where: { id: invite.id, usedAt: null },
        data: { usedAt: new Date() },
      })
      if (used.count === 0) throw new UserError(INVALID_LINK)
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, emailVerified: new Date() },
      })
    })

    revalidatePath("/login")
    return { ok: true }
  } catch (e) {
    return failure(e)
  }
}