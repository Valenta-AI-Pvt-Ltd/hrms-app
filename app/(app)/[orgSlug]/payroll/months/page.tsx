import { MonthList } from "@/components/payroll/months"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { requirePageRole } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { listPeriods } from "@/server/payroll/months"

export const metadata = { title: "Payroll months" }

export default async function MonthsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]), admin = actor.role !== "HR_MANAGER"
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="months" admin={admin} />
      <MonthList orgSlug={orgSlug} admin={admin} data={await payrollRead(orgSlug, "listPeriods", listPeriods)} />
    </div>
  )
}
