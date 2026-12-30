import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { AnalyticsSettings } from "@/components/analytics/settings-form"
import { requirePageRole } from "@/lib/access"
import { isoDay, orgToday } from "@/lib/dates"
import { getOrgSettings } from "@/lib/settings"
import { may } from "@/server/analytics/scope"

export const metadata = { title: "Analytics settings" }

export default async function AnalyticsSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  if (!may(actor, "analytics.configure")) notFound()
  const s = await getOrgSettings(actor.orgId)
  return (
    <div className="max-w-2xl space-y-5">
      <Link href={`/${orgSlug}/analytics`} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> Analytics</Link>
      <h1 className="text-xl font-semibold text-ink sm:text-2xl">Analytics settings</h1>
      <AnalyticsSettings orgSlug={orgSlug} saved={{ lateAfterMinutes: s.lateAfterMinutes, historyStart: s.historyStart }} today={isoDay(orgToday(s.timezone))} />
    </div>
  )
}
