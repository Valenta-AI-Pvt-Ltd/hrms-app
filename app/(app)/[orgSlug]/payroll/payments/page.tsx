import { PayrollHeader } from "@/components/payroll/payroll-header"
import { PaymentList } from "@/components/payroll/payments"
import { requirePageRole } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { listPayments } from "@/server/payroll/payments"

export const metadata = { title: "Bank payments" }

export default async function PaymentsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params, actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="payments" />
      <PaymentList orgSlug={orgSlug} data={await payrollRead(orgSlug, "listPayments", listPayments)} superAdmin={actor.role === "SUPER_ADMIN"} />
    </div>
  )
}
