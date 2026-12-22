import { notFound } from "next/navigation"
import { CasesTabs } from "@/components/helpdesk/cases-tabs"
import { HelpdeskList } from "@/components/helpdesk/helpdesk-list"
import { requireActor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { isHrRole } from "@/server/helpdesk-cases"

export const metadata = { title: "All tickets" }

export default async function HelpdeskTicketsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ show?: string }> }) {
  const { orgSlug } = await params
  const sp = await searchParams

  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }
  const isHr = isHrRole(actor.role)
  if (!isHr) notFound() // the all-tickets view is for HR; everyone else uses My Requests
  const showAll = sp.show === "all"
  const scope = { orgId: actor.orgId }

  const [tickets, counts, categories] = await Promise.all([
    unscopedPrisma.helpDeskTicket.findMany({
      where: { ...scope, ...(showAll ? {} : { status: { notIn: ["RESOLVED", "CLOSED"] } }) },
      include: { createdBy: { select: { name: true, email: true } }, assignedTo: { select: { name: true, email: true } }, _count: { select: { replies: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    unscopedPrisma.helpDeskTicket.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
    // Every Ask Us category, hidden ones too: their tickets still need to be found
    unscopedPrisma.helpDeskCategory.findMany({ where: scope, orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { name: true, icon: true } }),
  ])

  return (
    <div className="space-y-5">
      <CasesTabs orgSlug={orgSlug} page="tickets" isHr={isHr} />
      <HelpdeskList
        orgSlug={orgSlug}
        isHr={isHr}
        showAll={showAll}
        categories={categories}
        tickets={tickets.map((t) => ({
          id: t.id, title: t.title, category: t.category, status: t.status, createdAt: t.createdAt.toISOString(),
          by: t.createdBy.name ?? t.createdBy.email, priority: t.priority, assignee: t.assignedTo ? t.assignedTo.name ?? t.assignedTo.email : null,
          updatedAt: t.updatedAt.toISOString(), replies: t._count.replies,
        }))}
        counts={Object.fromEntries(counts.map((c) => [c.status, c._count._all]))}
      />
    </div>
  )
}
