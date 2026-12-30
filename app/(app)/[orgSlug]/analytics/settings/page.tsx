import { notFound } from "next/navigation"
import { ForecastScheduleForm, PayrollAccessForm, SuperAdminOnly } from "@/components/analytics/admin-settings"
import { AnalyticsHeader } from "@/components/analytics/header"
import { TABS } from "@/components/analytics/view-page"
import { AnalyticsSettings } from "@/components/analytics/settings-form"
import { requirePageRole } from "@/lib/access"
import { isoDay, orgToday } from "@/lib/dates"
import { unscopedPrisma } from "@/lib/prisma"
import { ROLE_LABELS, type Role } from "@/lib/rbac"
import { getOrgSettings } from "@/lib/settings"
import { may, mayPayroll } from "@/server/analytics/scope"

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
      <AnalyticsHeader
        orgSlug={orgSlug} role={actor.role} view="settings" scope="Whole company. These change how figures are counted for everyone."
        tabs={TABS.filter((t) => (t.id === "payroll" ? mayPayroll(actor, s) : may(actor, t.permission))).map(({ id, label }) => ({ id, label }))} canExport={false} canConfigure hasOwn={!!actor.employeeId}
      />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div>
          <AnalyticsSettings orgSlug={orgSlug} saved={{ lateAfterMinutes: s.lateAfterMinutes, historyStart: s.historyStart }} today={isoDay(orgToday(s.timezone))} />
        </div>
        <div className="space-y-5">
          {superAdmin ? (
            <>
              <ForecastScheduleForm orgSlug={orgSlug} saved={{ people: s.forecastPeopleSchedule, time: s.forecastTimeSchedule }} />
              <PayrollAccessForm orgSlug={orgSlug} saved={s.payrollAccess} people={hr.map((u) => ({ id: u.id, name: u.name ?? u.email, email: u.email, role: ROLE_LABELS[u.role as Role] }))} />
            </>
          ) : <SuperAdminOnly />}
        </div>
      </div>
    </div>
  )
}
