import { notFound } from "next/navigation"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { SettlementView } from "@/components/payroll/settlement"
import { requirePageRole } from "@/lib/access"
import { PayrollError, payrollRead } from "@/server/payroll/guard"
import { dueDays, getSettlement } from "@/server/payroll/settlements"

export const metadata = { title: "Final settlement" }

export default async function LeaverPage({ params }: { params: Promise<{ orgSlug: string; employeeId: string }> }) {
  const { orgSlug, employeeId } = await params, actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const data = await payrollRead(orgSlug, "listSettlements", (c) => getSettlement(c, employeeId)).catch((e) => { if (e instanceof PayrollError && e.status === 404) return null; throw e })
  if (!data) notFound()
  const [due] = await dueDays(actor.orgId, [data])
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="leavers" title={data.name} />
      <SettlementView key={data.run?.approval.revision ?? 0} orgSlug={orgSlug} data={data} due={due} superAdmin={actor.role === "SUPER_ADMIN"} />
    </div>
  )
}
