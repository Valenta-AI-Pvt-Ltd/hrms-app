import { ClaimsAdmin } from "@/components/payroll/claims-admin"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { requirePageRole } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { listClaims } from "@/server/payroll/claims"

export const metadata = { title: "Claims" }

export default async function ClaimsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { orgSlug } = await params, sp = await searchParams
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const search = typeof sp.q === "string" ? sp.q.slice(0, 100) : "", show = (["READY", "DONE"] as const).find((s) => s === sp.show) ?? "WAITING"
  const data = await payrollRead(orgSlug, "listClaims", (c) => listClaims(c, { search, show }))
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="claims" />
      <ClaimsAdmin key={show} orgSlug={orgSlug} data={data} show={show} q={search} />
    </div>
  )
}
