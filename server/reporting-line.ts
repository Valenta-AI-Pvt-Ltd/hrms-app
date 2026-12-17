import "server-only"
import type { Actor } from "@/lib/access"
import { everyoneUnder } from "@/lib/it-assets"
import { unscopedPrisma } from "@/lib/prisma"

/** True when the person reports to the signed-in user, directly or through others. */
export async function isAbove(actor: Actor, employeeId: string): Promise<boolean> {
  if (!actor.employeeId) return false
  const people = await unscopedPrisma.employee.findMany({ where: { orgId: actor.orgId }, select: { id: true, managerId: true } })
  return everyoneUnder(people, actor.employeeId).has(employeeId)
}
