import { DeskHeader } from "@/components/hr-desk/desk-header"
import { OnboardingControls } from "@/components/hr-desk/onboarding-controls"
import { OnboardingList } from "@/components/hr-desk/onboarding-list"
import { BadgeCheck, Gauge, ListTodo, UserPlus } from "lucide-react"
import { TravelFigures } from "@/components/travel/figures"
import { requirePageRole } from "@/lib/access"
import { canExport } from "@/lib/export"
import { deskShowing } from "@/lib/hr-desk"
import type { Search } from "@/lib/it-assets"
import { KEYS, readOnboardingFilters } from "@/lib/onboarding"
import { deskCounts } from "@/server/hr-desk"
import { isHr } from "@/server/it-assets"
import { onboardingPage } from "@/server/onboarding"

export const metadata = { title: "Onboarding checklist" }

export default async function OnboardingChecklistPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Search> }) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const hr = isHr(actor)
  const filters = readOnboardingFilters(sp, hr)
  const [r, counts] = await Promise.all([onboardingPage(actor, filters), deskCounts(actor)])

  return (
    <div className="space-y-4">
      <DeskHeader orgSlug={orgSlug} page="onboarding" counts={counts} />
      <OnboardingControls orgSlug={orgSlug} filters={filters} options={deskShowing(hr)} lists={r.lists} mayExport={canExport(actor.role)} isHr={hr} />
      <TravelFigures
        items={[
          { label: "New joiners", value: r.counts.all, note: "in this view", icon: UserPlus, tone: "brand" },
          { label: "Fully onboarded", value: r.counts.complete, note: `all ${KEYS.length} items done`, icon: BadgeCheck, tone: "green" },
          { label: "Items pending", value: r.open, note: "across joiners", icon: ListTodo, tone: "amber", alert: r.open > 0 },
          { label: "Average completion", value: `${r.average}%`, note: "of the checklist", icon: Gauge, tone: "violet" },
        ]}
      />
      <OnboardingList orgSlug={orgSlug} isHr={hr} filters={filters} rows={r.rows} counts={r.counts} total={r.total} page={r.page} pages={r.pages} />
    </div>
  )
}
