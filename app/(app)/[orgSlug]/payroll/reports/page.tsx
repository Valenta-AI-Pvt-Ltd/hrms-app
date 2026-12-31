import { PayrollHeader } from "@/components/payroll/payroll-header"
import { ReportPage } from "@/components/payroll/reports"
import { requirePageRole } from "@/lib/access"
import { REPORTS } from "@/lib/payroll/inputs"
import { payrollRead } from "@/server/payroll/guard"
import { getReport } from "@/server/payroll/reports"

export const metadata = { title: "Payroll reports" }

export default async function PayrollReportsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { orgSlug } = await params, sp = await searchParams
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const kind = REPORTS.find((k) => k === sp.kind) ?? "REGISTER", page = Number(sp.page) || 1
  const data = await payrollRead(orgSlug, "getReport", (c) => getReport(c, { kind, month: typeof sp.month === "string" ? sp.month : undefined, page: Math.trunc(page) }), 20_000)
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="reports" />
      <ReportPage orgSlug={orgSlug} kind={kind} data={data} />
    </div>
  )
}
