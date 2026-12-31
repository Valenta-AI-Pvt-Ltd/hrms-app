import { ArrearsAdmin } from "@/components/payroll/arrears"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { requirePageRole } from "@/lib/access"
import { listArrears } from "@/server/payroll/arrears"
import { payrollRead } from "@/server/payroll/guard"

export const metadata = { title: "Arrears" }
export const maxDuration = 60 // the preview calculates finished months again

export default async function ArrearsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const data = await payrollRead(orgSlug, "previewArrears", listArrears)
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="arrears" />
      <ArrearsAdmin orgSlug={orgSlug} data={data} />
    </div>
  )
}
