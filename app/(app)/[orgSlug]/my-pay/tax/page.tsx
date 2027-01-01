import { MyPayHeader, NoRecord } from "@/components/payroll/my-pay"
import { MyTax } from "@/components/payroll/my-tax"
import { requireActor } from "@/lib/access"
import { getMyDeclaration } from "@/server/payroll/declarations"
import { payrollRead } from "@/server/payroll/guard"

export const metadata = { title: "My income tax" }

export default async function MyTaxPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params, actor = await requireActor(orgSlug)
  return (
    <div className="space-y-4">
      <MyPayHeader orgSlug={orgSlug} page="tax" />
      {actor.employeeId ? <MyTax orgSlug={orgSlug} data={await payrollRead(orgSlug, "getMyDeclaration", (c) => getMyDeclaration(c))} /> : <NoRecord />}
    </div>
  )
}
