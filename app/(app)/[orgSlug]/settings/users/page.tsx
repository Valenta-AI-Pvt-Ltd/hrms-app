import { UsersRound } from "lucide-react"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { UsersAndRoles, type UserRow, type InviteRow } from "@/components/settings/users-and-roles"

export const metadata = { title: "Users and roles" }

export default async function UsersPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const now = new Date()

  const [org, users, invites] = await Promise.all([
    unscopedPrisma.organization.findUnique({ where: { id: actor.orgId }, select: { maxSeats: true } }),
    unscopedPrisma.user.findMany({
      where: { orgId: actor.orgId },
      select: {
        id: true,
        email: true,
        name: true,
        image: true,
        role: true,
        isActive: true,
        passwordHash: true, // only turned into a yes/no below, never sent to the browser
        employee: { select: { id: true, firstName: true, lastName: true, displayName: true, designation: true } },
      },
    }),
    unscopedPrisma.organizationInvite.findMany({
      where: { orgId: actor.orgId, usedAt: null, expiresAt: { gt: now } },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ])

  const pendingEmails = new Set(invites.map((i) => i.email.toLowerCase()))
  const byEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]))

  const rows: UserRow[] = users
    .map((u): UserRow => ({
      id: u.id,
      name:
        u.employee?.displayName ||
        [u.employee?.firstName, u.employee?.lastName].filter(Boolean).join(" ") ||
        u.name ||
        u.email,
      image: u.image,
      email: u.email,
      designation: u.employee?.designation ?? null,
      role: u.role,
      isActive: u.isActive,
      signIn: u.passwordHash ? "ready" : pendingEmails.has(u.email.toLowerCase()) ? "invited" : "none",
      isSelf: u.id === actor.userId,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const inviteRows: InviteRow[] = invites.map((i) => {
    const u = byEmail.get(i.email.toLowerCase())
    return {
      id: i.id,
      email: i.email,
      name: rows.find((r) => r.id === u?.id)?.name ?? i.email,
      employeeId: u?.employee?.id ?? null,
      expiresAt: i.expiresAt.toISOString(),
    }
  })

  return (
    <>
      <SettingsHeader icon={UsersRound} title="Users and roles" description="Who can sign in, and what each person can do." />
      <UsersAndRoles
        orgSlug={orgSlug}
        actorRole={actor.role}
        users={rows}
        invites={inviteRows}
        seatsUsed={users.filter((u) => u.isActive).length}
        maxSeats={org?.maxSeats ?? 50}
      />
    </>
  )
}
