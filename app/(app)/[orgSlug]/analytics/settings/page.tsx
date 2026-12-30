import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { ForecastScheduleForm, PayrollAccessForm, SuperAdminOnly } from "@/components/analytics/admin-settings"
import { AnalyticsSettings } from "@/components/analytics/settings-form"
import { requirePageRole } from "@/lib/access"
import { isoDay, orgToday } from "@/lib/dates"
import { unscopedPrisma } from "@/lib/prisma"
import { ROLE_LABELS, type Role } from "@/lib/rbac"
import { getOrgSettings } from "@/lib/settings"
import { may } from "@/server/analytics/scope"

export const metadata = { title: "Analytics settings" }

export default async function AnalyticsSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  if (!may(actor, "analytics.configure")) notFound()
  const s = await getOrgSettings(actor.orgId)
  const superAdmin = actor.role === "SUPER_ADMIN"
  const hr = superAdmin
    ? await unscopedPrisma.user.findMany({ where: { orgId: actor.orgId, isActive: true, role: { in: ["HR_ADMIN", "HR_MANAGER"] } }, select: { id: true, name: true, email: true, role: true }, orderBy: { name: "asc" } })
    : []
  return (
    <div className="space-y-5">
      <Link href={`/${orgSlug}/analytics`} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> Analytics</Link>
      <h1 className="text-xl font-semibold text-ink sm:text-2xl">Analytics settings</h1>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div className="space-y-2">
          <h2 className="text-[15px] font-semibold text-ink">Analytics settings</h2>
          <p className="text-sm text-muted">These change how figures are counted for everyone.</p>
          <AnalyticsSettings orgSlug={orgSlug} saved={{ lateAfterMinutes: s.lateAfterMinutes, historyStart: s.historyStart }} today={isoDay(orgToday(s.timezone))} />
        </div>
        <div className="space-y-5">
          {superAdmin ? (
            <>
              <ForecastScheduleForm orgSlug={orgSlug} saved={s.forecastSchedule} />
              <PayrollAccessForm orgSlug={orgSlug} saved={s.payrollAccess} people={hr.map((u) => ({ id: u.id, name: u.name ?? u.email, email: u.email, role: ROLE_LABELS[u.role as Role] }))} />
            </>
          ) : <SuperAdminOnly />}
        </div>
      </div>
    </div>
  )
}
