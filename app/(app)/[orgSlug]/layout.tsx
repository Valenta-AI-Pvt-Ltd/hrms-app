import { getDisplay } from "@/lib/preferences"
import { DisplayProvider } from "@/components/display-provider"
import { cookies } from "next/headers"
import { redirect, notFound } from "next/navigation"
import { requireActor, isServiceError, type Actor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { AppShell } from "@/components/nav/app-shell"
import { SIDEBAR_COOKIE } from "@/components/nav/sidebar-cookie"

export default async function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ orgSlug: string }>
}) {
  const { orgSlug } = await params

  let actor: Actor | null = null
  try {
    actor = await requireActor(orgSlug)
  } catch (e) {
    // A database or network failure is not the same as being signed out: show the error page
    if (isServiceError(e)) throw e
    // Signed in but wrong workspace ("Not found"): show not found.
    if (e instanceof Error && e.message === "Not found") notFound()
    // Signed out, or switched off: go to login.
    actor = null
  }
  if (!actor) redirect("/login")

  const [org, user, unread, display, cookieStore] = await Promise.all([
    unscopedPrisma.organization.findUnique({
      where: { id: actor.orgId },
      select: { name: true, plan: true },
    }),
    unscopedPrisma.user.findUnique({
      where: { id: actor.userId },
      select: { name: true, email: true, image: true },
    }),
    unscopedPrisma.notification.count({
      where: { userId: actor.userId, orgId: actor.orgId, isRead: false },
    }),
    getDisplay(),
    cookies(),
  ])
  if (!org) notFound()

  return (
    <AppShell
      orgSlug={orgSlug}
      orgName={org.name}
      plan={org.plan}
      userName={user?.name ?? user?.email ?? "User"}
      userEmail={user?.email ?? ""}
      userImage={user?.image ?? null}
      role={actor.role}
      unread={unread}
      sidebarClosed={cookieStore.get(SIDEBAR_COOKIE)?.value === "closed"}
    >
      <DisplayProvider timeZone={display.timeZone} companyTimeZone={display.companyTimeZone} dateFormat={display.dateFormat}>
        {children}
      </DisplayProvider>
    </AppShell>
  )
}