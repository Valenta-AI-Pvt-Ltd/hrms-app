import { notFound } from "next/navigation"
import { ClearancePageView } from "@/components/hr-desk/clearance-detail"
import { DeskHeader } from "@/components/hr-desk/desk-header"
import { requirePageRole } from "@/lib/access"
import { readClearanceFilters } from "@/lib/clearance"
import { clearancePage } from "@/server/clearance"
import { loadSigners, seesAllWith } from "@/server/clearance-signers"
import { deskCounts } from "@/server/hr-desk"
import { isHr } from "@/server/it-assets"

export const metadata = { title: "Clearance" }

/** One clearance on its own page. Only people who may see it in the list can open it. */
export default async function ClearanceDetailPage({ params }: { params: Promise<{ orgSlug: string; id: string }> }) {
  const { orgSlug, id } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const signers = await loadSigners(actor.orgId)
  const filters = readClearanceFilters({}, seesAllWith(actor, signers))
  const [r, counts] = await Promise.all([clearancePage(actor, filters, signers, id), deskCounts(actor)])
  if (!r.opened) notFound()

  return (
    <div className="space-y-4">
      <DeskHeader orgSlug={orgSlug} page="clearance" counts={counts} />
      <ClearancePageView orgSlug={orgSlug} isHr={isHr(actor)} today={r.today} row={r.opened} />
    </div>
  )
}
