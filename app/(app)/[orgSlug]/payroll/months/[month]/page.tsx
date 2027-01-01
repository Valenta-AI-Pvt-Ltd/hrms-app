import { notFound } from "next/navigation"
import { PayrollMonth } from "@/components/payroll/month"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { requirePageRole } from "@/lib/access"
import { month as isMonth } from "@/lib/payroll/inputs"
import { lopReport } from "@/server/loss-of-pay"
import { PayrollError, payrollRead } from "@/server/payroll/guard"
import { listInputs, type MonthFilter } from "@/server/payroll/months"

export const metadata = { title: "Payroll month" }

export default async function MonthPage({ params, searchParams }: { params: Promise<{ orgSlug: string; month: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { orgSlug, month } = await params, sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]), admin = actor.role !== "HR_MANAGER"
  if (!isMonth.safeParse(month).success) notFound()
  const text = (k: string) => (typeof sp[k] === "string" ? sp[k].slice(0, 100) : "")
  const show = (["INPUTS", "UNPAID", "PROBLEMS"] as const).find((s) => s === text("show"))
  const filter: MonthFilter = { search: text("q"), show, page: /^\d{1,5}$/.test(text("page")) ? Number(text("page")) : 1 }
  const lop = (await lopReport(actor, { month })).lines
  const data = await payrollRead(orgSlug, "listInputs", (c) => listInputs(c, { month, lop }, filter)).catch((e) => { if (e instanceof PayrollError && e.status === 404) return null; throw e })
  if (!data) notFound()
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="months" admin={admin} title={data.period.name} />
      <PayrollMonth orgSlug={orgSlug} data={data} admin={admin} filter={{ q: filter.search ?? "", show: show ?? "" }} />
    </div>
  )
}
