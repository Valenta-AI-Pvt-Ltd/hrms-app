import NextAuth from "next-auth"
import { PrismaAdapter } from "@auth/prisma-adapter"
import Credentials from "next-auth/providers/credentials"
import { unscopedPrisma } from "@/lib/prisma"
import { compare } from "bcryptjs"
import type { Role } from "@prisma/client"
import { isBlocked, recordFailure, clearFailures, ipFrom } from "@/lib/rate-limit"
import { redeemTicket } from "@/lib/sandbox-ticket"

const DUMMY_HASH = "$2a$12$CwTycUXWue0Thq9StjUM0uJ8.7n0m0c5Y2hQ6Fz3sQ7xK9w1bq5aS"

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  adapter: PrismaAdapter(unscopedPrisma),
  session: { strategy: "jwt" },
  providers: [
    Credentials({
      name: "Email",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        orgSlug: { label: "Workspace", type: "text" },
      },
                  async authorize(credentials, request) {
        try {
          if (!credentials?.email || !credentials?.password || !credentials?.orgSlug) return null
          const key = `login:${String(credentials.email).toLowerCase()}:${ipFrom(request.headers)}`
          if (isBlocked(key)) return null

          const org = await unscopedPrisma.organization.findUnique({
            where: { slug: credentials.orgSlug as string },
          })
          // Nobody signs in to a sandbox: it is opened from inside the real company
          const user = org && !org.sandboxOfId
            ? await unscopedPrisma.user.findFirst({
                where: {
                  orgId: org.id,
                  email: { equals: credentials.email as string, mode: "insensitive" },
                },
              })
            : null
                    const hashToCheck = user?.passwordHash ?? DUMMY_HASH
          const matches = await compare(credentials.password as string, hashToCheck)
          const valid = !!user?.passwordHash && user.isActive && matches
          if (!valid || !user) {
            recordFailure(key)
            return null
          }

          clearFailures(key)
          return user
        } catch {
          return null
        }
      },
    }),
    // Moves an admin into or out of a sandbox. The one-time ticket is made and used on the server only.
    Credentials({
      id: "sandbox",
      name: "Sandbox",
      credentials: { ticket: { type: "text" } },
      async authorize(credentials) {
        try {
          return await redeemTicket(credentials?.ticket)
        } catch (e) {
          console.error("[sandbox] ticket", e)
          return null
        }
      },
    }),
  ],
  callbacks: {
        async jwt({ token, user, account }) {
      const id = (user?.id ?? token.id ?? token.sub) as string | undefined
      if (!id) return token

      // From the row the password was checked against, so a reset at the same moment still ends this session
      if (user) token.sessionVersion = (user as { sessionVersion?: number }).sessionVersion ?? 0
      // Only a password proves who is there: a sandbox ticket does not count as a new sign-in
      if (user) token.signedInAt = account?.provider === "sandbox" ? undefined : Date.now()
      // Only a sandbox ticket sets these; any other sign-in clears them
      if (user) {
        const real = user as { sandboxRealUserId?: string; sandboxRealSessionVersion?: number }
        token.sandboxRealUserId = real.sandboxRealUserId
        token.sandboxRealSessionVersion = real.sandboxRealSessionVersion
      }

      const now = Date.now()
      const checkedAt = (token.checkedAt as number | undefined) ?? 0
      const stale = now - checkedAt > 5 * 60 * 1000

      // Re-read from the database at sign-in and then at most every 5 minutes
      if (user || stale) {
        const dbUser = await unscopedPrisma.user.findUnique({
          where: { id },
          select: { id: true, role: true, isActive: true, orgId: true, sessionVersion: true },
        })
        // The password was reset after this session signed in: the session is over
        if (dbUser && dbUser.sessionVersion !== (token.sessionVersion ?? 0)) return null
        if (dbUser) {
          token.id = dbUser.id
          token.role = dbUser.role
          token.isActive = dbUser.isActive
          token.orgId = dbUser.orgId
        } else {
          token.isActive = false // user was deleted
        }
        token.checkedAt = now
      }
      return token
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id as string
        session.user.role = token.role as Role
        session.user.isActive = token.isActive as boolean
        session.user.orgId = token.orgId as string | null
        session.user.sessionVersion = (token.sessionVersion as number | undefined) ?? 0
        session.user.signedInAt = token.signedInAt as number | undefined
        session.user.sandboxRealUserId = token.sandboxRealUserId as string | undefined
        session.user.sandboxRealSessionVersion = token.sandboxRealSessionVersion as number | undefined
      }
      return session
    },
    async signIn({ user, account }) {
      if (!user.email) return false
      if (account?.provider !== "credentials" && account?.provider !== "sandbox") {
        const existingUser = await unscopedPrisma.user.findFirst({
          where: { email: user.email, isActive: false },
        })
        if (existingUser) return false
      }
      return true
    },
        async redirect({ url, baseUrl }) {
      const base = process.env.NEXTAUTH_URL || process.env.AUTH_URL || baseUrl
      try {
        const target = new URL(url, base)
        // Only allow redirects that stay on our own site
        if (target.origin === new URL(base).origin) return target.toString()
      } catch {
        // fall through to the safe default
      }
      return base
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
})

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      name?: string | null
      email?: string | null
      image?: string | null
      role: Role
      isActive: boolean
      orgId: string | null
      sessionVersion?: number
      /** When the password was entered. Payments need a recent sign-in. */
      signedInAt?: number
      /** Inside a sandbox: the real admin. See requireActor in lib/access.ts. */
      sandboxRealUserId?: string
      sandboxRealSessionVersion?: number
    }
  }
}