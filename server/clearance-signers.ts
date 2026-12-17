import "server-only"
import type { Actor } from "@/lib/access"
import { CHOSEN, type ChosenStep } from "@/lib/clearance"
import { unscopedPrisma } from "@/lib/prisma"
import { isHr } from "@/server/it-assets"

export type Signer = { id: string; name: string } // an employee
export type Signers = Record<ChosenStep, Signer[]>

/** Who signs for IT, Admin and Finance. People who left the company are not in it. */
export async function loadSigners(orgId: string): Promise<Signers> {
  const rows = await unscopedPrisma.clearanceSigner.findMany({
    where: { orgId, employee: { orgId, status: { not: "SEPARATED" } } },
    select: { step: true, employee: { select: { id: true, firstName: true, lastName: true } } },
    orderBy: { employee: { firstName: "asc" } },
  })
  const of = (step: ChosenStep) => rows.filter((r) => r.step === step).map(({ employee: e }) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`.trim() }))
  return { it: of("it"), admin: of("admin"), finance: of("finance") }
}

/** The teams this person signs for. */
export const signsFor = (signers: Signers, employeeId: string | null) => CHOSEN.filter((s) => signers[s].some((p) => p.id === employeeId))

/** HR and the chosen signers see every exit: they have to sign them. */
export const seesAllWith = (actor: Actor, signers: Signers) => isHr(actor) || signsFor(signers, actor.employeeId).length > 0
export const seesAllClearances = async (actor: Actor) => isHr(actor) || seesAllWith(actor, await loadSigners(actor.orgId))
