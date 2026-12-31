import { MyPayHeader, NoRecord } from "@/components/payroll/my-pay"
import { MyLoansView } from "@/components/payroll/loans"
import { requireActor } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { myLoans } from "@/server/payroll/loans"

export const metadata = { title: "My loans" }

export default async function MyLoansPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params, actor = await requireActor(orgSlug)
  return (
    <div className="space-y-4">
      <MyPayHeader orgSlug={orgSlug} page="loans" />
      {actor.employeeId ? <MyLoansView orgSlug={orgSlug} data={await payrollRead(orgSlug, "listLoans", (c) => myLoans(c))} /> : <NoRecord />}
    </div>
  )
}
