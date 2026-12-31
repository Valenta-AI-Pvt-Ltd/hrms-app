import NextAuth from "next-auth"
import { authConfig } from "@/lib/auth.config"
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server"
import { keepNewestSession } from "@/lib/session-cookie"

const { auth } = NextAuth(authConfig)

const PUBLIC_ROUTES = [
  "/", "/pricing", "/login", "/signup", "/forgot-password", "/reset-password", "/invite",
  "/onboard", // candidate pre-onboarding link: no account, guarded by its own token + one-time code
  "/api/auth", "/api/billing/webhook", "/api/signup",
  "/api/onboard", // candidate document upload during pre-onboarding (uses the joiner cookie)
  "/api/places", // country, state and city lists for address dropdowns (public data; the onboarding form has no account)
  "/api/email-images", "/email-assets", // pictures in emails: email apps load them without an account
  "/api/cron", // checks CRON_SECRET itself
  "/api/v1", // the public API for other systems: checks its API key itself
]

const guard = auth((req) => {
  const { pathname } = req.nextUrl
  const session = req.auth
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin

  if (pathname.startsWith("/platform")) {
    if (!session?.user || session.user.role !== "SUPER_ADMIN") {
      return NextResponse.redirect(new URL("/login", baseUrl))
    }
    return NextResponse.next()
  }

  if (PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + "/"))) {
    return NextResponse.next()
  }

  if (!session?.user) {
    const loginUrl = new URL("/login", baseUrl)
    loginUrl.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(loginUrl)
  }

  if (session.user.isActive === false) {
    return NextResponse.redirect(new URL("/login?error=AccountDisabled", baseUrl))
  }

  const response = NextResponse.next()
  if (session.user.role) response.headers.set("x-user-role", session.user.role)
  if (session.user.orgId) response.headers.set("x-org-id", session.user.orgId)
  return response
})

export default async function proxy(req: NextRequest, event: NextFetchEvent) {
  // A null character in the address is never real. The database refuses it, which looked like an outage (503)
  if (/%00|\u0000/i.test(req.url)) return new NextResponse("Bad request", { status: 400, headers: { "Cache-Control": "no-store" } })
  const response = await (guard as unknown as (r: NextRequest, e: NextFetchEvent) => Promise<Response>)(req, event)
  return keepNewestSession(req, response)
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public/).*)" ],
}