import Link from "next/link"
import { ChevronRight, ShieldCheck, SlidersHorizontal } from "lucide-react"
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
      <Link href={`/${orgSlug}/settings/security`} className="flex items-center gap-3 rounded-xl border border-line bg-white px-5 py-4 hover:bg-page">
        <ShieldCheck className="h-[18px] w-[18px] flex-shrink-0 text-brand" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink">Password and security</span>
          <span className="block text-xs text-muted">Change your password</span>
        </span>
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
      </Link>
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
