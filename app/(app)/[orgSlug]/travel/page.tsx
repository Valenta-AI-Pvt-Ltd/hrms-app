import { CheckCircle2, Hourglass, Plane, XCircle } from "lucide-react"
import { TravelFigures } from "@/components/travel/figures"
import { RequestList } from "@/components/travel/request-list"
import { TravelBar } from "@/components/travel/travel-bar"
import { TravelHeader } from "@/components/travel/travel-header"
import { requirePageRole } from "@/lib/access"
import { canExport } from "@/lib/export"
import type { Search } from "@/lib/it-assets"
import { readTravelFilters } from "@/lib/travel"
import { isHr } from "@/server/it-assets"
import { travelCount, travelPage } from "@/server/travel"

export const metadata = { title: "Travel requests" }

export default async function TravelRequestsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const filters = readTravelFilters(sp)
  const [r, expenses] = await Promise.all([travelPage(actor, "requests", filters), travelCount(actor, "expenses")])
  const hr = isHr(actor)

  return (
    <div className="space-y-4">
      <TravelHeader orgSlug={orgSlug} page="requests" counts={{ requests: r.total, expenses }} showPermissions={hr} />
      <TravelBar orgSlug={orgSlug} tab="requests" filters={filters} mayExport={canExport(actor.role)} canAdd={r.canAdd} isHr={hr} choices={r.choices} selfId={actor.employeeId} />
      <TravelFigures
        items={[
          { label: "Waiting for approval", value: r.figures.pending, note: r.figures.pending > 0 ? "needs a decision" : "nothing waiting", icon: Hourglass, tone: "amber", alert: r.figures.pending > 0 },
          { label: "Approved", value: r.figures.approved, note: "ready to travel", icon: CheckCircle2, tone: "green" },
          { label: "Rejected", value: r.figures.rejected, note: "not going ahead", icon: XCircle, tone: "red" },
          { label: "All requests", value: r.figures.total, note: "in this view", icon: Plane, tone: "brand" },
        ]}
      />
      <RequestList orgSlug={orgSlug} rows={r.rows} total={r.total} page={r.page} pages={r.pages} size={filters.size} choices={r.choices} isHr={hr} selfId={actor.employeeId} />
    </div>
  )
}
