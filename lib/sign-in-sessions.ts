import "server-only"
import { unscopedPrisma } from "@/lib/prisma"

/*
 * One row per signed-in browser. The session cookie carries the row's id, and every request checks that the
 * row is still there and still fresh. Signing out deletes the row, so the cookie stops working at once, on
 * that device only. "Sign out of all other devices" and a password change delete the others.
 */

export const IDLE_MS = 12 * 60 * 60 * 1000 // unused for 12 hours: signed out
export const LONGEST_MS = 7 * 24 * 60 * 60 * 1000 // 7 days after signing in: signed out, however busy
const SEEN_EVERY_MS = 5 * 60 * 1000 // "last active" is written at most every 5 minutes

const fresh = (s: { createdAt: Date; lastSeenAt: Date }, now: number) => now - s.createdAt.getTime() < LONGEST_MS && now - s.lastSeenAt.getTime() < IDLE_MS

/** "Chrome on Windows" from the browser's description of itself. Only for the person to recognise the device. */
export function deviceName(agent: string | null | undefined): string | null {
  if (!agent) return null
  const browser = /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : null
  const system = /iPhone|iPad/.test(agent) ? "iPhone or iPad" : /Android/.test(agent) ? "Android" : /Windows/.test(agent) ? "Windows" : /Mac OS X|Macintosh/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : null
  return browser && system ? `${browser} on ${system}` : browser ?? system ?? "Unknown browser"
}

/** Starts a session at sign-in; also clears this person's sessions that have ended. */
export async function openSignIn(userId: string, agent: string | null | undefined): Promise<string> {
  const now = new Date()
  await unscopedPrisma.signInSession.deleteMany({ where: { userId, OR: [{ createdAt: { lt: new Date(now.getTime() - LONGEST_MS) } }, { lastSeenAt: { lt: new Date(now.getTime() - IDLE_MS) } }] } })
  const row = await unscopedPrisma.signInSession.create({ data: { userId, device: deviceName(agent)?.slice(0, 60) ?? null }, select: { id: true } })
  return row.id
}

/** Whether this cookie's session is still on. Notes the visit now and then for "last active". */
export async function signInIsLive(id: string | undefined, userId: string): Promise<boolean> {
  if (!id) return false
  const row = await unscopedPrisma.signInSession.findFirst({ where: { id, userId }, select: { createdAt: true, lastSeenAt: true } })
  const now = Date.now()
  if (!row || !fresh(row, now)) return false
  if (now - row.lastSeenAt.getTime() > SEEN_EVERY_MS) await unscopedPrisma.signInSession.updateMany({ where: { id }, data: { lastSeenAt: new Date(now) } })
  return true
}

export const closeSignIn = (id: string, userId: string) => unscopedPrisma.signInSession.deleteMany({ where: { id, userId } })

/** Every session of this person except the one given (none: all of them). */
export const closeOtherSignIns = (userId: string, keep?: string) => unscopedPrisma.signInSession.deleteMany({ where: { userId, ...(keep ? { NOT: { id: keep } } : {}) } })

export type SignedIn = { id: string; device: string; signedInAt: string; lastSeenAt: string; current: boolean }
export async function mySignIns(userId: string, current: string | undefined): Promise<SignedIn[]> {
  const now = Date.now()
  const rows = await unscopedPrisma.signInSession.findMany({ where: { userId }, orderBy: { lastSeenAt: "desc" }, take: 50 })
  return rows.filter((r) => fresh(r, now)).map((r) => ({ id: r.id, device: r.device ?? "Unknown browser", signedInAt: r.createdAt.toISOString(), lastSeenAt: r.lastSeenAt.toISOString(), current: r.id === current }))
}
