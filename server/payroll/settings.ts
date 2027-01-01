import "server-only"
import type { PayrollContext } from "@/server/payroll/guard"

const day = (s: string) => new Date(`${s}T00:00:00Z`)
const text = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null

export type PayrollSettings = { onePersonApproval: boolean; changeWarningPct: string; overtimeHours?: string | null; overtimeTimes?: string | null }

/** Who may approve alone, and how big a change of net pay must be to give a warning. */
export async function saveSettings({ tx, actor, log }: PayrollContext, d: PayrollSettings) {
  const where = { orgId: actor.orgId }
  const old = await tx.payrollSetting.findUnique({ where })
  const values = { ...d, updatedById: actor.userId }
  const now = await tx.payrollSetting.upsert({ where, create: { ...where, ...values }, update: values })
  const overtime = (s: typeof old) => (s?.overtimeHours && s.overtimeTimes ? { overtimeHours: s.overtimeHours.toFixed(2), overtimeTimes: s.overtimeTimes.toFixed(2) } : {})
  await log({
    entity: "payroll_setting", entityId: actor.orgId,
    before: { onePersonApproval: old?.onePersonApproval ?? false, changeWarningPct: old?.changeWarningPct.toFixed(2) ?? "10.00", ...overtime(old) },
    after: { onePersonApproval: now.onePersonApproval, changeWarningPct: now.changeWarningPct.toFixed(2), ...overtime(now) },
  })
  return { message: "Payroll settings saved", data: { onePerson: now.onePersonApproval, switched: (old?.onePersonApproval ?? false) !== now.onePersonApproval, orgId: actor.orgId, orgSlug: actor.orgSlug, userId: actor.userId } }
}

export type Window = { kind: "DECLARATION" | "PROOF"; opens: string; closes: string }

/** The days on which people can declare their investments, or send the proofs. */
export async function setWindow({ tx, actor, log }: PayrollContext, d: Window) {
  const where = { orgId: actor.orgId }, declaration = d.kind === "DECLARATION"
  const old = await tx.payrollSetting.findUnique({ where })
  const values = {
    ...(declaration ? { declarationOpens: day(d.opens), declarationCloses: day(d.closes) } : { proofOpens: day(d.opens), proofCloses: day(d.closes) }),
    updatedById: actor.userId,
  }
  await tx.payrollSetting.upsert({ where, create: { ...where, ...values }, update: values })
  await log({
    entity: "payroll_setting", entityId: actor.orgId,
    before: { kind: d.kind, opens: text(declaration ? old?.declarationOpens : old?.proofOpens), closes: text(declaration ? old?.declarationCloses : old?.proofCloses) },
    after: { ...d },
  })
  return { message: "Dates saved" }
}
