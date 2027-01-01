import { PayrollHeader } from "@/components/payroll/payroll-header"
import { PayrollSettings } from "@/components/payroll/settings"
import { requirePageRole } from "@/lib/access"
import { isoDay } from "@/lib/dates"
import { INDIA_STATES } from "@/lib/india-states"
import { payrollRead } from "@/server/payroll/guard"
import { listRules } from "@/server/payroll/rules"
import { ruleFacts } from "@/lib/payroll/rule-text"

export const metadata = { title: "Payroll settings" }

export default async function PayrollSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const [saved, rules] = await Promise.all([
    payrollRead(orgSlug, "getSettings", (c) => c.tx.payrollSetting.findUnique({ where: { orgId: c.actor.orgId } })),
    payrollRead(orgSlug, "listRules", (c) => listRules(c)),
  ])
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="settings" />
      <PayrollSettings
        orgSlug={orgSlug} superAdmin={actor.role === "SUPER_ADMIN"}
        settings={{ onePersonApproval: saved?.onePersonApproval ?? false, changeWarningPct: saved?.changeWarningPct.toString() ?? "10", overtimeHours: saved?.overtimeHours?.toString() ?? null, overtimeTimes: saved?.overtimeTimes?.toString() ?? null }}
        rules={rules.map((r) => ({
          id: r.id, code: r.code, state: r.state && (INDIA_STATES[r.state] ?? r.state), from: isoDay(r.effectiveFrom), to: r.effectiveTo && isoDay(r.effectiveTo), facts: ruleFacts(r.code, r.value),
          source: r.sourceName, url: r.sourceUrl, readOn: isoDay(r.readOn), official: r.official, check: r.check && { by: r.check.checkedBy, note: r.check.note, on: isoDay(r.check.createdAt) },
        }))}
      />
    </div>
  )
}
