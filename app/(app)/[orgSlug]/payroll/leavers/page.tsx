import { LeaverList } from "@/components/payroll/leavers"
import { PayrollHeader } from "@/components/payroll/payroll-header"
import { requirePageRole } from "@/lib/access"
import { payrollRead } from "@/server/payroll/guard"
import { today } from "@/server/payroll/salaries"
import { dueDays, listSettlements } from "@/server/payroll/settlements"

export const metadata = { title: "Leavers" }

export default async function LeaversPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { orgSlug } = await params, sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const search = typeof sp.q === "string" ? sp.q.slice(0, 100) : "", show = sp.show === "DONE" ? "DONE" as const : "OPEN" as const
  const rows = await payrollRead(orgSlug, "listSettlements", (c) => listSettlements(c, { search, show })), due = await dueDays(actor.orgId, rows)
  return (
    <div className="space-y-4">
      <PayrollHeader orgSlug={orgSlug} page="leavers" />
      <LeaverList orgSlug={orgSlug} rows={rows.map((r, i) => ({ ...r, due: r.due ?? due[i] }))} show={show} q={search} today={await today(actor.orgId)} />
    </div>
  )
}
