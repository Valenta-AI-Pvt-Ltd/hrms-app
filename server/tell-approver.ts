import "server-only"
import type { Actor } from "@/lib/access"
import { notifyEmployee, notifyHr } from "@/lib/notify"
import { unscopedPrisma } from "@/lib/prisma"
import { pageUrl } from "@/lib/app-url"
import { queueEmail } from "@/server/emails"
import { approverFor, loadRouting, needsNoApproval } from "@/server/approvals"

/**
 * Tells the person who has to decide on a request of `actor`, or HR when nobody is routed. Same
 * type as the reminders, which cannot be switched off. Best effort: the request is saved already.
 * `asked` follows the name, for example "asked for 2 days of leave from 14 Dec."
 */
export async function tellApprover(actor: Actor, title: string, asked: string, page: string) {
  try {
    const employeeId = actor.employeeId!
    const [routing, me] = await Promise.all([
      loadRouting(unscopedPrisma, actor.orgId),
      unscopedPrisma.employee.findFirstOrThrow({ where: { id: employeeId, orgId: actor.orgId }, select: { firstName: true, lastName: true, displayName: true } }),
    ])
    const notice = { orgId: actor.orgId, title, body: `${me.displayName ?? `${me.firstName} ${me.lastName}`} ${asked}`, type: "approval", link: `/${actor.orgSlug}/leave/${page}` }
    if (needsNoApproval(routing, employeeId)) return // approved at once: nothing waits for anyone
    const approver = approverFor(routing, "leave", employeeId)
    if (approver) await notifyEmployee({ ...notice, employeeId: approver })
    else await notifyHr({ ...notice, exceptUserId: actor.userId })
    await queueEmail(actor.orgId, "leave-request", {
      to: approver ? { employeeId: approver } : { hrExcept: actor.userId }, about: employeeId,
      vars: { request: asked, link: pageUrl(notice.link) },
    })
  } catch (e) {
    console.error("[leave] the approver was not told", e)
  }
}
