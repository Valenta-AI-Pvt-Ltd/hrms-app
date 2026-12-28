import { AllocationControls } from "@/components/general/allocation-controls"
import { AllocationList } from "@/components/general/allocation-list"
import { GeneralHeader } from "@/components/general/general-header"
import { CalendarClock, Clock3, Armchair, UserCheck } from "lucide-react"
import { TravelFigures } from "@/components/travel/figures"
import { requirePageRole } from "@/lib/access"
import { canExport } from "@/lib/export"
import { ENDING_SOON_DAYS, readAllocationFilters } from "@/lib/general"
import { deskShowing } from "@/lib/hr-desk"
import type { Search } from "@/lib/it-assets"
import { allocationCount, allocationsPage } from "@/server/allocations"
import { exitCount } from "@/server/exit-interviews"
import { isHr } from "@/server/it-assets"

export const metadata = { title: "Allocation logs" }

export default async function AllocationLogsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const hr = isHr(actor)
  const filters = readAllocationFilters(sp, hr)
  const [r, allocations, exits] = await Promise.all([allocationsPage(actor, filters), allocationCount(actor), exitCount(actor)])

  return (
    <div className="space-y-4">
      <GeneralHeader orgSlug={orgSlug} page="allocations" counts={{ allocations, exits }} />
      <AllocationControls orgSlug={orgSlug} filters={filters} options={deskShowing(hr)} lists={r.lists} mayExport={canExport(actor.role)} canAdd={r.canAdd} canImport={r.canImport} choices={r.choices} />
      <TravelFigures
        items={[
          { label: "Allocated full time", value: r.figures.full, note: "in this view", icon: UserCheck, tone: "green" },
          { label: "Allocated part time", value: r.figures.part, note: "in this view", icon: Clock3, tone: "brand" },
          { label: "Unallocated / bench", value: r.figures.bench, note: "no current allocation", icon: Armchair, tone: "amber" },
          { label: `Ending in ${ENDING_SOON_DAYS} days`, value: r.figures.ending, note: "plan the next project", icon: CalendarClock, tone: "red", alert: r.figures.ending > 0 },
        ]}
      />
      <AllocationList orgSlug={orgSlug} rows={r.rows} total={r.total} page={r.page} pages={r.pages} size={filters.size} choices={r.choices} lines={r.lists.lines} regions={r.lists.regions} places={r.lists.places} canAdd={r.canAdd} />
    </div>
  )
}
