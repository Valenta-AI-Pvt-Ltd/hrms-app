import "server-only"
import type { RuleRow } from "@/lib/payroll/rules"
import { PayrollError, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"

const day = (d: Date) => d.toISOString().slice(0, 10)

/** All rules for the calculation, with what this company has confirmed. Read once for each run. */
export async function ruleRows(tx: PayrollTx, orgId: string): Promise<RuleRow[]> {
  const rows = await tx.statutoryRule.findMany({ include: { checks: { where: { orgId }, select: { id: true } } } })
  return rows.map((r) => ({ id: r.id, code: r.code, state: r.state, from: day(r.effectiveFrom), to: r.effectiveTo && day(r.effectiveTo), value: r.value, checked: r.checks.length > 0 }))
}

/** The rules with their source and who checked them, the newest first. */
export async function listRules({ tx, actor }: PayrollContext, f: { code?: string; state?: string; onDate?: string } = {}) {
  const on = f.onDate ? new Date(`${f.onDate}T00:00:00Z`) : null
  const rows = await tx.statutoryRule.findMany({
    where: { code: f.code, state: f.state, ...(on ? { effectiveFrom: { lte: on }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: on } }] } : {}) },
    include: { checks: { where: { orgId: actor.orgId }, select: { checkedBy: true, note: true, createdAt: true } } },
    orderBy: [{ code: "asc" }, { effectiveFrom: "desc" }],
  })
  return rows.map(({ checks, ...r }) => ({ ...r, check: checks[0] ?? null }))
}

/** Records that the company's payroll adviser has confirmed a rule. This cannot be undone. */
export async function checkRule({ tx, actor, log }: PayrollContext, d: { ruleId: string; checkedBy: string; note?: string }) {
  const rule = await tx.statutoryRule.findUnique({ where: { id: d.ruleId } })
  if (!rule) throw new PayrollError("Not found", 404)
  // skipDuplicates: two people at the same moment both get a clear answer
  const { count } = await tx.statutoryRuleCheck.createMany({ data: [{ orgId: actor.orgId, ...d, confirmedById: actor.userId }], skipDuplicates: true })
  if (!count) throw new PayrollError("This rule is already confirmed", 409)
  await log({ entity: "statutory_rule", entityId: rule.id, after: { checkedBy: d.checkedBy, note: d.note ?? null, source: rule.sourceName, official: rule.official } })
  return { message: "Rule confirmed" }
}
