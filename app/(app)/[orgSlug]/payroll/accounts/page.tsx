import { AccountsPage } from "@/components/payroll/accounts"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { requirePageRole } from "@/lib/access"
import { listJournals } from "@/server/payroll/accounts"
import { payrollRead } from "@/server/payroll/guard"

export const metadata = { title: "Payroll accounts" }

export default async function PayrollAccountsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="accounts" />
      <AccountsPage orgSlug={orgSlug} data={await payrollRead(orgSlug, "listJournals", listJournals)} />
    </div>
  )
}
