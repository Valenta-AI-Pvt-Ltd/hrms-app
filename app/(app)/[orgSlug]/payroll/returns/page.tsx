import { PayrollHeader } from "@/components/payroll/payroll-header"
import { ReturnsPage } from "@/components/payroll/returns"
import { requirePageRole } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { listReturns } from "@/server/payroll/returns"

export const metadata = { title: "Returns" }

export default async function PayrollReturnsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="returns" />
      <ReturnsPage orgSlug={orgSlug} data={await payrollRead(orgSlug, "listFilings", listReturns)} />
    </div>
  )
}
