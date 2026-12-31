import { notFound } from "next/navigation"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { PayrollRunView } from "@/components/payroll/run"
import { requirePageRole } from "@/lib/access"
import { month as isMonth } from "@/lib/payroll/inputs"
import { PayrollError, payrollRead } from "@/server/payroll/guard"
import { monthName } from "@/server/payroll/months"
import { getRun, listIssues, type RunFilter } from "@/server/payroll/runs"

export const metadata = { title: "Calculated salaries" }
export const maxDuration = 60 // the calculation starts after the answer of its action

export default async function RunPage({ params, searchParams }: { params: Promise<{ orgSlug: string; month: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { orgSlug, month } = await params, sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]), admin = actor.role !== "HR_MANAGER"
  if (!isMonth.safeParse(month).success) notFound()
  const text = (k: string) => (typeof sp[k] === "string" ? sp[k].slice(0, 100) : "")
  const show = (["BLOCKING", "WARNING"] as const).find((s) => s === text("show"))
  const filter: RunFilter = { search: text("q"), show, page: /^\d{1,5}$/.test(text("page")) ? Number(text("page")) : 1 }
  const data = await Promise.all([
    payrollRead(orgSlug, "listIssues", (c) => listIssues(c, month)),
    admin ? payrollRead(orgSlug, "getRun", (c) => getRun(c, month, filter)) : null,
  ]).catch((e) => { if (e instanceof PayrollError && e.status === 404) return null; throw e })
  if (!data) notFound()
  const [issues, run] = data
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="months" admin={admin} title={monthName(month)} />
      <PayrollRunView orgSlug={orgSlug} month={month} admin={admin} superAdmin={actor.role === "SUPER_ADMIN"} issues={issues} periodId={run?.periodId ?? null} inputsOpen={run?.inputsOpen ?? false} run={run?.run ?? null} filter={{ q: filter.search ?? "", show: show ?? "" }} />
    </div>
  )
}
