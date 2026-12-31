import { PayrollHeader } from "@/components/payroll/payroll-header"
import { TaxAdmin } from "@/components/payroll/tax-admin"
import { requirePageRole } from "@/lib/access"
import { listDeclarations, type TaxFilter } from "@/server/payroll/declarations"
import { payrollRead } from "@/server/payroll/guard"

export const metadata = { title: "Tax declarations" }

export default async function TaxPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { orgSlug } = await params, sp = await searchParams
  await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const text = (k: string) => (typeof sp[k] === "string" ? sp[k].slice(0, 100) : "")
  const show = (["WAITING", "SENT", "NONE"] as const).find((s) => s === text("show"))
  const filter: TaxFilter = { search: text("q"), show, page: /^\d{1,5}$/.test(text("page")) ? Number(text("page")) : 1 }
  const data = await payrollRead(orgSlug, "listDeclarations", (c) => listDeclarations(c, filter))
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="tax" />
      <TaxAdmin orgSlug={orgSlug} data={data} filter={{ q: filter.search ?? "", show: show ?? "" }} />
    </div>
  )
}
