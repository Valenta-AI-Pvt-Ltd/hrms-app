import Link from "next/link"
import { requirePageRole } from "@/lib/access"
import { getOrgSettings } from "@/lib/settings"
import { GeneralForm } from "@/components/settings/general-form"

export const metadata = { title: "General settings" }

export default async function GeneralPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const s = await getOrgSettings(actor.orgId)

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center gap-3">
        <Link href={`/${orgSlug}/settings`} className="text-sm text-gray-500 hover:text-ink">
          ← Settings
        </Link>
        <span className="text-gray-300">/</span>
        <span className="text-sm font-medium">General</span>
      </div>
      <GeneralForm
        orgSlug={orgSlug}
        initial={{
          weeklyHours: s.weeklyHours,
          timesheetMaxRows: s.timesheetMaxRows,
          categories: s.helpdeskCategories.join("\n"),
          aiEnabled: s.ai.enabled,
        }}
      />
    </div>
  )
}