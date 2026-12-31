import { notFound } from "next/navigation"
import { MyPayHeader, MyPayslipsView, NoRecord } from "@/components/payroll/my-pay"
import { requireActor } from "@/lib/access"
import { PayrollError, payrollRead } from "@/server/payroll/guard"
import { listMyPayslips, payslipOf } from "@/server/payroll/payslips"

export const metadata = { title: "My payslips" }

export default async function MyPayPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { orgSlug } = await params, { slip } = await searchParams, actor = await requireActor(orgSlug)
  if (!actor.employeeId) return <div className="space-y-4"><MyPayHeader orgSlug={orgSlug} page="payslips" /><NoRecord /></div>
  const data = await payrollRead(orgSlug, "listMyPayslips", (c) => listMyPayslips(c))
  // Only from the own list: an admin could open other payslips by their id
  const id = slip === undefined ? data.payslips[0]?.id : data.payslips.find((p) => p.id === slip)?.id
  if (slip !== undefined && !id) notFound()
  const open = id ? await payrollRead(orgSlug, "downloadPayslip", (c) => payslipOf(c, { runEmployeeId: id })).catch((e) => { if (e instanceof PayrollError && e.status === 404) notFound(); throw e }) : null
  return (
    <div className="space-y-4">
      <MyPayHeader orgSlug={orgSlug} page="payslips" />
      <MyPayslipsView orgSlug={orgSlug} data={data} slip={open} />
    </div>
  )
}
