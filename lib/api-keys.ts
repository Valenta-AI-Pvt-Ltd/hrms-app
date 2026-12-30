import "server-only"
import { createHash, randomBytes, timingSafeEqual } from "crypto"
import { unscopedPrisma } from "@/lib/prisma"

/*
 * Keys that let another system call the public API of one company. A key looks like
 * "hrms_<prefix>_<secret>". Only its sha256 is stored, so a stolen database cannot be used to call the API,
 * and the whole key is shown once, when it is made.
 */

export const API_SCOPES = ["employees:write"] as const
export type ApiScope = (typeof API_SCOPES)[number]
export const MAX_KEYS = 20

const hashOf = (key: string) => createHash("sha256").update(key).digest("hex")
const KEY_RE = /^hrms_([a-z0-9]{12})_([A-Za-z0-9_-]{43})$/

/** A new key. Returns the whole key, which must be shown once and never again. */
export function newKey(): { key: string; prefix: string; hash: string } {
  const prefix = randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "0").slice(0, 12)
  const key = `hrms_${prefix}_${randomBytes(32).toString("base64url")}`
  return { key, prefix, hash: hashOf(key) }
}

export type KeyOwner = { keyId: string; orgId: string; createdById: string; scopes: string[] }

/**
 * Who a request comes from, from its "Authorization: Bearer <key>" header. Null for a missing, malformed,
 * unknown or revoked key, a key without the scope, or a company that is a sandbox copy.
 */
export async function keyFromRequest(req: Request, scope: ApiScope): Promise<KeyOwner | null> {
  const header = req.headers.get("authorization") ?? ""
  const m = /^Bearer\s+(\S+)$/i.exec(header)
  const parts = m && KEY_RE.exec(m[1])
  if (!m || !parts) return null
  const row = await unscopedPrisma.apiKey.findUnique({ where: { prefix: parts[1] } })
  if (!row || row.revokedAt || !row.scopes.includes(scope)) return null
  const sent = Buffer.from(hashOf(m[1]), "hex"), want = Buffer.from(row.hash, "hex")
  if (sent.length !== want.length || !timingSafeEqual(sent, want)) return null
  const org = await unscopedPrisma.organization.findUnique({ where: { id: row.orgId }, select: { sandboxOfId: true } })
  if (!org || org.sandboxOfId) return null
  // The person who made it must still be an active Super Admin of the company
  const maker = await unscopedPrisma.user.findFirst({ where: { id: row.createdById, orgId: row.orgId, isActive: true, role: "SUPER_ADMIN" }, select: { id: true } })
  if (!maker) return null
  await unscopedPrisma.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
  return { keyId: row.id, orgId: row.orgId, createdById: row.createdById, scopes: row.scopes }
}
