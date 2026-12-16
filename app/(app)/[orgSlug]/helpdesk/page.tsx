import { notFound } from "next/navigation"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { HelpdeskList } from "@/components/helpdesk/helpdesk-list"

export const metadata = { title: "Help desk" }

const HR_ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]

export default async function HelpdeskPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ show?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams

  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }

  const isHr = HR_ROLES.includes(actor.role)
  const showAll = sp.show === "all"

  // Employees only ever see their own tickets
  const scope = { orgId: actor.orgId, ...(isHr ? {} : { createdById: actor.userId }) }

  const [tickets, counts] = await Promise.all([
    unscopedPrisma.helpDeskTicket.findMany({
      where: { ...scope, ...(showAll ? {} : { status: { notIn: ["RESOLVED", "CLOSED"] } }) },
      include: {
        createdBy: { select: { name: true, email: true } },
        assignedTo: { select: { name: true, email: true } },
        _count: { select: { replies: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    // Tickets per status, for the figures at the top
    unscopedPrisma.helpDeskTicket.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
  ])

  return (
    <HelpdeskList
      orgSlug={orgSlug}
      isHr={isHr}
      showAll={showAll}
      tickets={tickets.map((t) => ({
        id: t.id,
        title: t.title,
        category: t.category,
        status: t.status,
        createdAt: t.createdAt.toISOString(),
        by: t.createdBy.name ?? t.createdBy.email,
        priority: t.priority,
        assignee: t.assignedTo ? t.assignedTo.name ?? t.assignedTo.email : null,
        updatedAt: t.updatedAt.toISOString(),
        replies: t._count.replies,
      }))}
      counts={Object.fromEntries(counts.map((c) => [c.status, c._count._all]))}
    />
  )
}