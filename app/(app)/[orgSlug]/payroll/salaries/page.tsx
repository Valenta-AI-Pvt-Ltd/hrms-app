import { PayrollHeader } from "@/components/payroll/payroll-header"
import { SalaryTable } from "@/components/payroll/salary-table"
import { requirePageRole } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { listSalaries, today, type SalaryFilter } from "@/server/payroll/salaries"
import { listStructures } from "@/server/payroll/structures"

export const metadata = { title: "Salaries" }

export default async function SalariesPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const text = (k: string) => (typeof sp[k] === "string" ? sp[k].slice(0, 100) : "")
  const status = (["NONE", "WAITING", "SET"] as const).find((s) => s === text("status"))
  const filter: SalaryFilter = { search: text("q") || undefined, departmentId: text("department") || undefined, status, page: /^\d{1,5}$/.test(text("page")) ? Number(text("page")) : 1 }
  const [list, { structures }] = await Promise.all([
    payrollRead(orgSlug, "listSalaries", (c) => listSalaries(c, filter)),
    payrollRead(orgSlug, "listStructures", listStructures),
  ])
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="salaries" waiting={list.waiting} />
      <SalaryTable
        orgSlug={orgSlug} list={list} filter={{ q: filter.search ?? "", department: filter.departmentId ?? "", status: status ?? "" }} today={await today(actor.orgId)}
        structures={structures.filter((s) => !s.retired && s.versions.length).map((s) => ({ id: s.id, name: s.name, from: s.versions.at(-1)!.from, components: s.versions[0].lines.filter((l) => l.method !== "REMAINDER").map((l) => ({ code: l.code, name: l.name })) }))}
      />
    </div>
  )
}
