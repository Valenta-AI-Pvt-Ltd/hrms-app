import { ExitControls } from "@/components/general/exit-controls"
import { ExitList, ExitSteps } from "@/components/general/exit-list"
import { GeneralHeader } from "@/components/general/general-header"
import { CalendarX2, ClipboardPen, ListChecks, Repeat } from "lucide-react"
import { TravelFigures } from "@/components/travel/figures"
import { requirePageRole } from "@/lib/access"
import { canExport } from "@/lib/export"
import { readExitFilters } from "@/lib/general"
import { deskShowing } from "@/lib/hr-desk"
import type { Search } from "@/lib/it-assets"
import { allocationCount } from "@/server/allocations"
import { exitCount, exitsPage } from "@/server/exit-interviews"
import { isHr } from "@/server/it-assets"

export const metadata = { title: "Exit interviews" }

export default async function ExitInterviewsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const hr = isHr(actor)
  const filters = readExitFilters(sp, hr)
  const [r, allocations, exits] = await Promise.all([exitsPage(actor, filters), allocationCount(actor), exitCount(actor)])

  return (
    <div className="space-y-4">
      <GeneralHeader orgSlug={orgSlug} page="exits" counts={{ allocations, exits }} />
      <ExitControls orgSlug={orgSlug} filters={filters} options={deskShowing(hr)} lists={r.lists} mayExport={canExport(actor.role)} isHr={hr} canImport={r.canImport} choices={r.choices} />
      <TravelFigures
        items={[
          { label: "Exits this month", value: r.figures.thisMonth, note: `separation date in ${r.monthName}`, icon: CalendarX2, tone: "brand" },
          { label: "Interviews pending", value: r.figures.pending, note: "resigned, form not filled", icon: ClipboardPen, tone: "amber", alert: r.figures.pending > 0 },
          { label: "Would rejoin", value: r.figures.rejoin === null ? "—" : `${r.figures.rejoin}%`, note: "share answering Yes", icon: Repeat, tone: "green" },
          { label: "Clearances open", value: r.figures.open, note: "started from exit forms", icon: ListChecks, tone: "violet" },
        ]}
      />
      <ExitList orgSlug={orgSlug} rows={r.rows} total={r.total} page={r.page} pages={r.pages} size={filters.size} choices={r.choices} isHr={hr} />
      <ExitSteps />
    </div>
  )
}
