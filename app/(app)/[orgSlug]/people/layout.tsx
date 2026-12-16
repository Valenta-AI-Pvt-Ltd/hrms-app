import { notFound } from "next/navigation"
import { PeopleTabs } from "@/components/people/dashboard"
import { requireActor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { isHrApprover } from "@/lib/approval-routing"

const MANAGE_ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER"]

export default async function PeopleLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ orgSlug: string }>
}) {
  const { orgSlug } = await params

  let actor
  try {
    actor = await requireActor(orgSlug)
  } catch {
    notFound()
  }

  // The Approvals tab: HR roles, and anyone with direct reports (they approve their team)
  const canApprove =
    isHrApprover(actor.role) ||
    (!!actor.employeeId &&
      (await unscopedPrisma.employee.count({ where: { orgId: actor.orgId, managerId: actor.employeeId } })) > 0)

  return (
    <div>
      <PeopleTabs orgSlug={orgSlug} canManage={MANAGE_ROLES.includes(actor.role)} canApprove={canApprove} />
      {children}
    </div>
  )
}