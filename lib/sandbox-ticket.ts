import { createHash, randomBytes } from "crypto"
import { unscopedPrisma } from "@/lib/prisma"

/*
 * How an admin moves into and out of a sandbox. The whole session becomes the test person, so every page,
 * action and API route that asks "who is this?" gets the sandbox, with nothing to remember in each of them.
 * The ticket is made and used inside one server action. It lasts a minute and works once.
 * lib/access.ts checks on every request that the admin may still be there.
 */

const LIFE_MS = 60_000
const sha = (s: string) => createHash("sha256").update(s).digest("hex")

export async function makeTicket(t: { targetUserId: string; realUserId: string; realSessionVersion: number; leaving?: boolean }): Promise<string> {
  const raw = randomBytes(32).toString("hex")
  // Old tickets are of no use to anybody
  await unscopedPrisma.sandboxTicket.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60_000) } } })
  await unscopedPrisma.sandboxTicket.create({ data: { ...t, leaving: t.leaving ?? false, tokenHash: sha(raw), expiresAt: new Date(Date.now() + LIFE_MS) } })
  return raw
}

/** Uses a ticket up and returns the person the session becomes, or null. */
export async function redeemTicket(raw: unknown) {
  if (typeof raw !== "string" || !/^[a-f0-9]{64}$/.test(raw)) return null
  const tokenHash = sha(raw)
  const used = await unscopedPrisma.sandboxTicket.updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } })
  if (used.count !== 1) return null
  const t = await unscopedPrisma.sandboxTicket.findUniqueOrThrow({ where: { tokenHash } })
  const select = { id: true, email: true, name: true, isActive: true, orgId: true, sessionVersion: true, org: { select: { sandboxOfId: true } } } as const
  const [target, real] = await Promise.all([
    unscopedPrisma.user.findUnique({ where: { id: t.targetUserId }, select }),
    unscopedPrisma.user.findUnique({ where: { id: t.realUserId }, select }),
  ])
  if (!target?.isActive || !real?.isActive || real.org?.sandboxOfId || real.sessionVersion !== t.realSessionVersion) return null
  const person = { id: target.id, email: target.email, name: target.name, sessionVersion: target.sessionVersion }
  if (t.leaving) return target.id === real.id ? person : null
  // Into a sandbox of the admin's own company, and nowhere else
  if (!target.org?.sandboxOfId || target.org.sandboxOfId !== real.orgId) return null
  return { ...person, sandboxRealUserId: real.id, sandboxRealSessionVersion: real.sessionVersion }
}
