import { RaiseRequest } from "@/components/hr-desk/raise-request"
import { RequestControls } from "@/components/hr-desk/request-controls"
import { RequestList } from "@/components/hr-desk/request-list"
import { Figures } from "@/components/it-assets/parts"
import { requirePageRole } from "@/lib/access"
import { canExport } from "@/lib/export"
import { deskShowing, readRequestFilters } from "@/lib/hr-desk"
import type { Search } from "@/lib/it-assets"
import { myLine, requestsPage } from "@/server/hr-desk"
import { isHr } from "@/server/it-assets"

export const metadata = { title: "HR support requests" }

export default async function HrDeskPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const hr = isHr(actor)
  const filters = readRequestFilters(sp, hr)
  const [r, me] = await Promise.all([requestsPage(actor, filters, typeof sp.open === "string" ? sp.open : undefined), myLine(actor)])

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] text-muted">HR · People desk</p>
        <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">HR support requests</h1>
        <p className="mt-1 text-[13px] text-muted">Questions and issues raised with HR, and how each was resolved</p>
      </div>
      <RequestControls orgSlug={orgSlug} filters={filters} options={deskShowing(hr)} lists={r.lists} mayExport={canExport(actor.role)}>
        <RaiseRequest orgSlug={orgSlug} me={me} isHr={hr} />
      </RequestControls>
      <Figures
        items={[
          { label: "Total requests", value: r.counts.all, note: "in this view" },
          { label: "Open", value: r.counts.OPEN, note: "waiting for HR" },
          { label: "Resolved", value: r.counts.COMPLETED, note: "closed by HR" },
          { label: "High priority", value: r.high, note: "raised as urgent" },
        ]}
      />
      <RequestList orgSlug={orgSlug} isHr={hr} filters={filters} rows={r.rows} opened={r.opened} counts={r.counts} total={r.total} page={r.page} pages={r.pages} />
    </div>
  )
}
