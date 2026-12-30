import "server-only"
import { createHash, randomBytes } from "crypto"
import { UserError } from "@/lib/employee-edit"
import { hashOtp, newOtp, otpExpiry, otpOk } from "@/lib/joiner-auth"
import { mailIsOn } from "@/lib/mail"
import { unscopedPrisma } from "@/lib/prisma"
import { sendEmail } from "@/server/emails"

/*
 * The one-time code between opening an invite or reset link and setting the password, like the one a
 * candidate gets. The right code gives a ticket, and setting the password uses that ticket: so the
 * server, not the page, makes sure nobody skips the code. Only hashes are stored.
 */

export type LinkKind = "invite" | "reset"
export const CODE_MINUTES = 15
const MAX_TRIES = 5 // wrong tries for one code
const MAX_CODES = 6 // codes for one link, so guessing over many codes does not work either
const INVALID = { invite: "This invite link is invalid or has expired. Ask HR for a new one.", reset: "This reset link is invalid or has expired. Ask for a new one." }

const sha = (s: string) => createHash("sha256").update(s).digest("hex")

/** Without email there is no way to send a code, so an invite link that HR passed on works alone. Reset links only exist with email. */
export const codeNeeded = (kind: LinkKind) => kind === "reset" || mailIsOn()

// The two tables have the same columns for this
type Row = { id: string; usedAt: Date | null; expiresAt: Date; codeHash: string | null; codeExpiry: Date | null; codeTries: number; codesSent: number }
type Table = { updateMany: (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }> }
const table = (kind: LinkKind) => (kind === "invite" ? unscopedPrisma.organizationInvite : unscopedPrisma.passwordReset) as unknown as Table

/** The usable link and the account it is for, or null. */
export async function findLink(kind: LinkKind, raw: unknown) {
  if (typeof raw !== "string" || !/^[a-f0-9]{64}$/.test(raw)) return null
  const select = { id: true, orgId: true, email: true, name: true, isActive: true, passwordHash: true, employee: { select: { firstName: true } } } as const
  let row: Row | null
  let user
  if (kind === "invite") {
    const invite = await unscopedPrisma.organizationInvite.findUnique({ where: { token: sha(raw) } })
    row = invite
    user = invite && (await unscopedPrisma.user.findFirst({ where: { orgId: invite.orgId, email: invite.email, org: { is: { sandboxOfId: null } } }, select }))
    if (user?.passwordHash) return null // an invite is only for someone without a password
  } else {
    const reset = await unscopedPrisma.passwordReset.findUnique({ where: { tokenHash: sha(raw) }, include: { user: { select } } })
    row = reset
    user = reset?.user
  }
  if (!row || row.usedAt || row.expiresAt <= new Date() || !user?.isActive || !user.orgId) return null
  return { row, user: { id: user.id, orgId: user.orgId, email: user.email, firstName: user.employee?.firstName || user.name?.split(" ")[0] || "there" } }
}

export const maskEmail = (email: string) => email.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + "•".repeat(Math.max(1, b.length)) + c)

/** What the page shows for a link: nothing about the account unless the link works. */
export async function linkState(kind: LinkKind, raw: unknown) {
  const found = await findLink(kind, raw)
  return found ? { email: maskEmail(found.user.email), codeNeeded: codeNeeded(kind) } : null
}

export async function sendCode(kind: LinkKind, raw: unknown): Promise<string> {
  const found = await findLink(kind, raw)
  if (!found) throw new UserError(INVALID[kind])
  const code = newOtp()
  // Counted in the same step, so clicks at the same moment cannot pass the limit
  const { count } = await table(kind).updateMany({
    where: { id: found.row.id, usedAt: null, codesSent: { lt: MAX_CODES } },
    data: { codeHash: hashOtp(code), codeExpiry: otpExpiry(), codeTries: 0, codesSent: { increment: 1 }, ticketHash: null },
  })
  if (!count) throw new UserError(`Too many codes were sent for this link. ${kind === "invite" ? "Ask HR for a new invite." : "Ask for a new reset link."}`)
  try {
    const sent = await sendEmail(found.user.orgId, "password-code", { to: { email: found.user.email, firstName: found.user.firstName }, vars: { code, minutes: String(CODE_MINUTES) } })
    if (sent === "off") throw new Error("no mail service")
  } catch (e) {
    console.error("[link-code] the code was not sent", e)
    throw new UserError("The code could not be sent. Please try again in a few minutes.")
  }
  return `We sent a code to ${maskEmail(found.user.email)}`
}

/** Checks the typed code. Returns the ticket that setting the password needs. */
export async function checkCode(kind: LinkKind, raw: unknown, typed: unknown): Promise<string> {
  const found = await findLink(kind, raw)
  if (!found) throw new UserError(INVALID[kind])
  const { row } = found
  if (!row.codeHash) throw new UserError("Send a new code first")
  // The try is counted before the code is compared, so many guesses at once still count one by one
  const counted = await table(kind).updateMany({ where: { id: row.id, codeHash: row.codeHash, codeTries: { lt: MAX_TRIES } }, data: { codeTries: { increment: 1 } } })
  if (!counted.count) throw new UserError("Too many wrong codes. Send a new code and try again.")
  if (typeof typed !== "string" || !otpOk(row.codeHash, row.codeExpiry, typed)) throw new UserError("That code is wrong or has expired")
  const ticket = randomBytes(32).toString("hex")
  const { count } = await table(kind).updateMany({ where: { id: row.id, codeHash: row.codeHash }, data: { codeHash: null, codeExpiry: null, ticketHash: sha(ticket) } })
  if (!count) throw new UserError("That code was already used. Send a new one.")
  return ticket
}

/** Added to the update that uses up the link: without the right ticket it matches nothing. */
export const ticketWhere = (kind: LinkKind, ticket: unknown) => (codeNeeded(kind) ? { ticketHash: typeof ticket === "string" ? sha(ticket) : "none" } : {})
