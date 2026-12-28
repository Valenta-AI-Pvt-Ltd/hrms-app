import { redirect } from "next/navigation"
import { ClearanceControls } from "@/components/hr-desk/clearance-controls"
import { ClearanceList } from "@/components/hr-desk/clearance-list"
import { ClearanceSteps } from "@/components/hr-desk/clearance-steps"
import { DeskHeader } from "@/components/hr-desk/desk-header"
import { BadgeCheck, CalendarClock, Hourglass, TriangleAlert } from "lucide-react"
import { TravelFigures } from "@/components/travel/figures"
import { requirePageRole } from "@/lib/access"
import { readClearanceFilters } from "@/lib/clearance"
import { canExport } from "@/lib/export"
import { deskShowing } from "@/lib/hr-desk"
import type { Search } from "@/lib/it-assets"
import { clearancePage } from "@/server/clearance"
import { loadSigners, seesAllWith } from "@/server/clearance-signers"
import { deskCounts } from "@/server/hr-desk"
import { isHr } from "@/server/it-assets"

export const metadata = { title: "Clearance" }

export default async function ClearancePage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  // Old links and notices opened a pop-up; the clearance is a page now
  if (typeof sp.open === "string") redirect(`/${orgSlug}/hr-desk/clearance/${sp.open}`)
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const hr = isHr(actor)
  const signers = await loadSigners(actor.orgId)
  const seesAll = seesAllWith(actor, signers)
  const filters = readClearanceFilters(sp, seesAll)
  const [r, counts] = await Promise.all([clearancePage(actor, filters, signers, typeof sp.open === "string" ? sp.open : undefined), deskCounts(actor)])
  const month = new Date(r.today).toLocaleString("en-GB", { month: "long", timeZone: "UTC" })

  return (
    <div className="space-y-4">
      <DeskHeader orgSlug={orgSlug} page="clearance" counts={counts} />
      <ClearanceControls orgSlug={orgSlug} filters={filters} options={deskShowing(seesAll)} lists={r.lists} mayExport={canExport(actor.role)} isHr={hr} />
      <TravelFigures
        items={[
          { label: "Leaving this month", value: r.figures.leaving, note: `relieving in ${month}`, icon: CalendarClock, tone: "brand" },
          { label: "Clearance in progress", value: r.figures.open, note: "sign-offs pending", icon: Hourglass, tone: "amber" },
          { label: "Cleared this year", value: r.figures.cleared, note: "fully signed off", icon: BadgeCheck, tone: "green" },
          { label: "Overdue sign-offs", value: r.figures.overdue, note: "past relieving date", icon: TriangleAlert, tone: "red", alert: r.figures.overdue > 0 },
        ]}
      />
      <ClearanceList orgSlug={orgSlug} isHr={hr} today={r.today} filters={filters} rows={r.rows} opened={r.opened} total={r.total} page={r.page} pages={r.pages} />
      <ClearanceSteps orgSlug={orgSlug} isHr={hr} signers={signers} />
    </div>
  )
}
