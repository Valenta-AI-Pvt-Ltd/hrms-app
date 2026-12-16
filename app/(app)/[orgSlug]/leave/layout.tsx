import { redirect } from "next/navigation"
import { LeaveHeader } from "@/components/leave/leave-header"
import { isServiceError, requireActor, type Actor } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { canSeeApprovals } from "@/server/approvals"
import { waitingCompOff } from "@/server/leave-credits"
import { leaveApprovals } from "@/server/leave-team"
import { waitingWfh } from "@/server/wfh"

export default async function LeaveLayout({ children, params }: { children: React.ReactNode; params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  let actor: Actor
  try {
    actor = await requireActor(orgSlug)
  } catch (e) {
    if (isServiceError(e)) throw e
    redirect("/login")
  }
  const [approvals, user, compOff, wfh] = await Promise.all([
    leaveApprovals(actor),
    unscopedPrisma.user.findUnique({ where: { id: actor.userId }, select: { name: true, email: true } }),
    waitingCompOff(actor),
    waitingWfh(actor),
  ])
  return (
    <div className="space-y-5">
      <LeaveHeader
        orgSlug={orgSlug}
        name={user?.name ?? user?.email ?? ""}
        team={canSeeApprovals(approvals.routing, actor)}
        waiting={approvals.mine.leave.length + compOff.length}
        wfh={wfh.length}
      />
      {children}
    </div>
  )
}
