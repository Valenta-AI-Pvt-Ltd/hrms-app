import { LoansAdmin } from "@/components/payroll/loans"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { requirePageRole } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { listLoans } from "@/server/payroll/loans"

export const metadata = { title: "Loans" }

export default async function LoansPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { orgSlug } = await params, sp = await searchParams
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const search = typeof sp.q === "string" ? sp.q.slice(0, 100) : "", show = (["OPEN", "DONE"] as const).find((s) => s === sp.show) ?? "WAITING"
  const data = await payrollRead(orgSlug, "listLoans", (c) => listLoans(c, { search, show }))
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="loans" />
      <LoansAdmin key={show} orgSlug={orgSlug} data={data} show={show} q={search} />
    </div>
  )
}
