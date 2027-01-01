import { MyPayHeader, NoRecord } from "@/components/payroll/my-pay"
import { MyClaimsView } from "@/components/payroll/my-claims"
import { requireActor } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { myClaims } from "@/server/payroll/claims"

export const metadata = { title: "My claims" }

export default async function MyClaimsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params, actor = await requireActor(orgSlug)
  return (
    <div className="space-y-4">
      <MyPayHeader orgSlug={orgSlug} page="claims" />
      {actor.employeeId ? <MyClaimsView orgSlug={orgSlug} data={await payrollRead(orgSlug, "listClaims", (c) => myClaims(c))} /> : <NoRecord />}
    </div>
  )
}
