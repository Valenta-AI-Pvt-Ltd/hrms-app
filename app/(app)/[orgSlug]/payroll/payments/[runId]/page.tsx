import { notFound } from "next/navigation"
import { PaymentRun } from "@/components/payroll/payment-run"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { requirePageRole } from "@/lib/access"
import { payrollRead, PayrollError } from "@/server/payroll/guard"
import { getPayment } from "@/server/payroll/payments"

export const metadata = { title: "Bank payment" }

export default async function PaymentPage({ params }: { params: Promise<{ orgSlug: string; runId: string }> }) {
  const { orgSlug, runId } = await params
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const data = await payrollRead(orgSlug, "listPayments", (c) => getPayment(c, runId), 20_000).catch((e: unknown) => { if (e instanceof PayrollError && e.status === 404) notFound(); throw e })
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="payments" title={`${data.title}${data.settlement ? `, ${data.settlement}` : ""}`} />
      <PaymentRun orgSlug={orgSlug} data={data} />
    </div>
  )
}
