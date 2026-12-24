import { SlidersHorizontal } from "lucide-react"
import { requirePageRole } from "@/lib/access"
import { loadPreferences } from "@/lib/preferences"
import { getOrgSettings } from "@/lib/settings"
import { timeZoneOptions } from "@/lib/time-zones"
import { PreferencesForm } from "@/components/settings/preferences-form"
import { SettingsHeader } from "@/components/settings/settings-header"

export const metadata = { title: "Personal preferences" }

export default async function PreferencesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"])
  const [preferences, { timezone }] = await Promise.all([loadPreferences(actor.userId), getOrgSettings(actor.orgId)])
  const now = new Date()

  return (
    <>
      <SettingsHeader icon={SlidersHorizontal} title="Personal preferences" description="How the app looks and what it tells you. These settings are only for you." />
      <PreferencesForm
        orgSlug={orgSlug}
        saved={preferences}
        companyTimeZone={timezone}
        zones={timeZoneOptions(now, [timezone, preferences.timeZone])}
        now={now.toISOString()}
      />
    </>
  )
}
