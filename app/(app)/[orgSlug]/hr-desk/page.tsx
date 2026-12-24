import { DeskHeader } from "@/components/hr-desk/desk-header"
import { RaiseRequest } from "@/components/hr-desk/raise-request"
import { RequestControls } from "@/components/hr-desk/request-controls"
import { RequestList } from "@/components/hr-desk/request-list"
import { CircleCheckBig, Flame, Inbox, MailOpen } from "lucide-react"
import { TravelFigures } from "@/components/travel/figures"
import { requirePageRole } from "@/lib/access"
import { canExport } from "@/lib/export"
import { deskShowing, readRequestFilters } from "@/lib/hr-desk"
import type { Search } from "@/lib/it-assets"
import { deskCounts, myLine, requestsPage } from "@/server/hr-desk"
import { isHr } from "@/server/it-assets"

export const metadata = { title: "HR support requests" }

export default async function HrDeskPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const hr = isHr(actor)
  const filters = readRequestFilters(sp, hr)
  const [r, me, counts] = await Promise.all([requestsPage(actor, filters, typeof sp.open === "string" ? sp.open : undefined), myLine(actor), deskCounts(actor)])

  return (
    <div className="space-y-4">
      <DeskHeader orgSlug={orgSlug} page="requests" counts={counts} />
      <RequestControls orgSlug={orgSlug} filters={filters} options={deskShowing(hr)} lists={r.lists} mayExport={canExport(actor.role)}>
        <RaiseRequest orgSlug={orgSlug} me={me} isHr={hr} />
      </RequestControls>
      <TravelFigures
        items={[
          { label: "Total requests", value: r.counts.all, note: "in this view", icon: Inbox, tone: "brand" },
          { label: "Open", value: r.counts.OPEN, note: "waiting for HR", icon: MailOpen, tone: "amber" },
          { label: "Resolved", value: r.counts.COMPLETED, note: "closed by HR", icon: CircleCheckBig, tone: "green" },
          { label: "High priority", value: r.high, note: "raised as urgent", icon: Flame, tone: "red", alert: r.high > 0 },
        ]}
      />
      <RequestList orgSlug={orgSlug} isHr={hr} filters={filters} rows={r.rows} opened={r.opened} counts={r.counts} total={r.total} page={r.page} pages={r.pages} />
    </div>
  )
}
