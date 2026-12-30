import { Settings2 } from "lucide-react"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { getOrgSettings } from "@/lib/settings"
import { GeneralForm } from "@/components/settings/general-form"
import { CategoryList } from "@/components/helpdesk/manage-cases"
import { manageData } from "@/server/helpdesk-cases"

export const metadata = { title: "General settings" }

export default async function GeneralPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const [s, { categories }] = await Promise.all([getOrgSettings(actor.orgId), manageData(actor)])

  return (
    <div className="space-y-5">
      <SettingsHeader icon={Settings2} title="General" description="Timesheets, the HR assistant and the help desk categories." />
      <GeneralForm
        orgSlug={orgSlug}
        initial={{
          weeklyHours: s.weeklyHours,
          timesheetMaxRows: s.timesheetMaxRows,
          aiEnabled: s.ai.enabled,
        }}
      />
      {/* Saved at once, one by one, so it is not part of the form above */}
      <CategoryList orgSlug={orgSlug} categories={categories} />
    </div>
  )
}