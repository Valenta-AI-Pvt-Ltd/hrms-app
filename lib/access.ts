import { cache } from "react"
import { notFound } from "next/navigation"
import { auth } from "@/lib/auth"
import { unscopedPrisma } from "@/lib/prisma"
import { signInIsLive } from "@/lib/sign-in-sessions"
import type { Role } from "@prisma/client"

export type Actor = {
  userId: string
  orgId: string
  orgSlug: string
  role: Role
  employeeId: string | null
  /** Set only inside a sandbox: the real admin behind this test person, and the company they came from. */
  sandbox?: { id: string; name: string; realUserId: string; homeOrgId: string; homeSlug: string }
}

/** Who may open a sandbox. Checked again on every request made inside it. */
export const SANDBOX_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]

// The person is not signed in, is switched off, or has no access.
export class AuthError extends Error {
  constructor(message: "Not signed in" | "Not allowed" | "Not found") {
    super(message)
    this.name = "AuthError"
  }
}

// The database or network failed. This is not the same as being signed out.
export class ServiceError extends Error {
  constructor() {
    super("The service is temporarily unavailable")
    this.name = "ServiceError"
  }
}

export const isServiceError = (e: unknown) => e instanceof Error && e.name === "ServiceError"
export const isAuthError = (e: unknown) => e instanceof Error && e.name === "AuthError"

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Checks the signed-in user against the database on every request.
// One quick retry covers a short database hiccup.
async function loadUser(id: string) {
  const query = () =>
    unscopedPrisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        isActive: true,
        orgId: true,
        sessionVersion: true,
        org: { select: { slug: true, sandboxOfId: true, sandboxCopy: { select: { id: true, name: true, orgId: true, archivedAt: true, org: { select: { slug: true } } } } } },
        employee: { select: { id: true } },
      },
    })

  try {
    return await query()
  } catch {
    await pause(300)
    try {
      return await query()
    } catch (second) {
      console.error("[access] database lookup failed", second) // the real error stays in the server log
      throw new ServiceError()
    }
  }
}

const loadUserCached = cache(loadUser)
// Once per request: the sign-in row of this browser still exists (not signed out, not too old)
const liveCached = cache(async (sid: string | undefined, userId: string) => {
  try { return await signInIsLive(sid, userId) } catch (e) { console.error("[access] sign-in check failed", e); throw new ServiceError() }
})

type SandboxOrg = { sandboxOfId: string | null; sandboxCopy: { id: string; name: string; orgId: string; archivedAt: Date | null; org: { slug: string } } | null }
/**
 * A sandbox can only be reached by switching into it from the real company. So a session in a sandbox
 * must name the real admin, and that admin must still be allowed to be there: active, in the company the
 * sandbox belongs to, an admin, and signed in since their last password reset. The other way round, a
 * session that names a real admin must be in a sandbox. Anything else is refused.
 */
async function sandboxOf(org: SandboxOrg, realUserId: string | undefined, realSessionVersion: number | undefined): Promise<Actor["sandbox"]> {
  if (!org.sandboxOfId && !realUserId) return undefined
  const box = org.sandboxCopy
  if (!org.sandboxOfId || !realUserId || !box || box.archivedAt || box.orgId !== org.sandboxOfId) throw new AuthError("Not signed in")
  const real = await realAdmin(org.sandboxOfId, realUserId, realSessionVersion)
  if (!real) throw new AuthError("Not signed in")
  return { id: box.id, name: box.name, realUserId: real.id, homeOrgId: box.orgId, homeSlug: box.org.slug }
}

/** The admin behind a sandbox session, if they may still be there. */
async function realAdmin(homeOrgId: string, id: string, sessionVersion: number | undefined) {
  const real = await loadUserCached(id)
  const ok = real?.isActive && real.org && real.orgId === homeOrgId && SANDBOX_ROLES.includes(real.role) && real.sessionVersion === (sessionVersion ?? 0)
  return ok ? { id: real.id, sessionVersion: real.sessionVersion, slug: real.org!.slug } : null
}

/**
 * The real admin of a session whose sandbox was archived or reset while they were inside. They can do nothing
 * in the old copy, but need not sign in again: they may go back to their own account. Null for everybody else.
 */
export async function closedSandbox() {
  const session = await auth()
  const { id, sandboxRealUserId, sandboxRealSessionVersion, sessionVersion } = session?.user ?? {}
  if (!id || !sandboxRealUserId) return null
  const user = await loadUserCached(id)
  if (!user?.isActive || !user.org?.sandboxOfId || user.sessionVersion !== (sessionVersion ?? 0)) return null
  if (!(await liveCached(session?.user.sid, user.id))) return null
  const box = user.org.sandboxCopy // only the copy in use now has one
  if (box && !box.archivedAt) return null
  return realAdmin(user.org.sandboxOfId, sandboxRealUserId, sandboxRealSessionVersion)
}

export async function requireActor(orgSlug?: string, roles?: Role[]): Promise<Actor> {
  const session = await auth()
  const id = session?.user?.id
  if (!id) throw new AuthError("Not signed in")

  const user = await loadUserCached(id)
  if (!user || !user.isActive || !user.orgId || !user.org) throw new AuthError("Not allowed")
  // Signed in before the password was reset: refused at once, without waiting for the token's own check
  if (user.sessionVersion !== (session.user.sessionVersion ?? 0)) throw new AuthError("Not signed in")
  // Signed out on this browser (or from another device), or unused for too long: the cookie no longer works
  if (!(await liveCached(session.user.sid, user.id))) throw new AuthError("Not signed in")
  const sandbox = await sandboxOf(user.org, session.user.sandboxRealUserId, session.user.sandboxRealSessionVersion)
  if (orgSlug && user.org.slug !== orgSlug) throw new AuthError("Not found")
  if (roles && !roles.includes(user.role)) throw new AuthError("Not allowed")

  return {
    userId: user.id,
    orgId: user.orgId,
    orgSlug: user.org.slug,
    role: user.role,
    employeeId: user.employee?.id ?? null,
    ...(sandbox ? { sandbox } : {}),
  }
}

// Use at the top of a page: shows "not found" unless the user has one of the roles.
// A database failure is not "not found", so it goes to the error page instead.
export async function requirePageRole(orgSlug: string, roles: Role[]) {
  try {
    return await requireActor(orgSlug, roles)
  } catch (e) {
    if (isServiceError(e)) throw e
    notFound()
  }
}