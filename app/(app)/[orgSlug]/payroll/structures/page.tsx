import { PayrollHeader } from "@/components/payroll/payroll-header"
import { StructureList } from "@/components/payroll/structures"
import { requirePageRole } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { today } from "@/server/payroll/salaries"
import { listStructures } from "@/server/payroll/structures"

export const metadata = { title: "Salary structures" }

export default async function StructuresPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const [data, day] = await Promise.all([payrollRead(orgSlug, "listStructures", listStructures), today(actor.orgId)])
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="structures" />
      <StructureList orgSlug={orgSlug} data={data} today={day} />
    </div>
  )
}
