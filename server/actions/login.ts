"use server"

import { unscopedPrisma } from "@/lib/prisma"
import { compare } from "bcryptjs"
import { clientIp, loginFailed, loginLocked, loginWorked } from "@/lib/rate-limit"

// A real bcrypt hash of a random string, used so "no user" takes as long as "wrong password"
const DUMMY_HASH = "$2a$12$CwTycUXWue0Thq9StjUM0uJ8.7n0m0c5Y2hQ6Fz3sQ7xK9w1bq5aS"

export type WorkspaceMatch = { slug: string; name: string; email: string }
/** locked: too many wrong tries, the minutes to wait. Said only after a wrong try, so it tells nothing new about the email */
export type WorkspaceAnswer = { matches: WorkspaceMatch[]; locked?: number }

// Returns only workspaces where the password is correct.
export async function findWorkspaces(
  email: string,
  password: string
): Promise<WorkspaceAnswer> {
  const cleanEmail = (email ?? "").trim()
  if (!cleanEmail || !password) return { matches: [] }

  const ip = await clientIp()
  const wait = loginLocked(cleanEmail, ip)
  if (wait !== null) return { matches: [], locked: wait }

  const users = await unscopedPrisma.user.findMany({
    where: {
      email: { equals: cleanEmail, mode: "insensitive" },
      isActive: true,
      orgId: { not: null },
      passwordHash: { not: null },
    },
    select: { email: true, passwordHash: true, orgId: true },
    take: 20,
  })

  // Always ask for the organisations, even when no user was found, so an existing email and an
  // unknown email make the same number of database round trips and take the same time.
  const orgIds = [...new Set(users.map((u) => u.orgId).filter((id): id is string => !!id))]
  const orgs = await unscopedPrisma.organization.findMany({
    where: { id: { in: orgIds.length > 0 ? orgIds : ["none"] }, sandboxOfId: null }, // nobody signs in to a sandbox
    select: { id: true, slug: true, name: true },
  })
  const orgById = new Map(orgs.map((o) => [o.id, o] as const))

  const matches: WorkspaceMatch[] = []
  // One password check always runs, so "no such user" costs the same as "wrong password"
  if (users.length === 0) await compare(password, DUMMY_HASH)
  for (const u of users) {
    const org = u.orgId ? orgById.get(u.orgId) : undefined
    if (!u.passwordHash || !org) continue
    if (await compare(password, u.passwordHash)) {
      matches.push({ slug: org.slug, name: org.name, email: u.email })
    }
  }

  if (matches.length === 0) loginFailed(cleanEmail, ip)
  else loginWorked(cleanEmail, ip)

  return { matches }
}