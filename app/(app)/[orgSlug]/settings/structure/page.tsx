import { Network } from "lucide-react"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { Structure } from "@/components/settings/structure"
import { getOrgSettings } from "@/lib/settings"

export const metadata = { title: "Departments and locations" }

export default async function StructurePage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])

  const [departments, locations, { geofence }] = await Promise.all([
    unscopedPrisma.department.findMany({
      where: { orgId: actor.orgId },
      orderBy: { name: "asc" },
      include: { _count: { select: { employees: true, children: true, jobPostings: true } } },
    }),
    unscopedPrisma.location.findMany({
      where: { orgId: actor.orgId },
      orderBy: { name: "asc" },
      include: { _count: { select: { employees: true, holidays: true } } },
    }),
    getOrgSettings(actor.orgId),
  ])

  return (
    <div className="space-y-5">
      <SettingsHeader icon={Network} title="Departments and locations" description="The departments people belong to, and the places they work from." />
      <Structure
        orgSlug={orgSlug}
        departments={departments.map((d) => ({
          id: d.id, name: d.name, code: d.code,
          people: d._count.employees, children: d._count.children, postings: d._count.jobPostings,
        }))}
        locations={locations.map((l) => ({
          id: l.id, name: l.name, city: l.city, country: l.country, timezone: l.timezone,
          latitude: l.latitude, longitude: l.longitude, radiusM: l.radiusM,
          people: l._count.employees, holidays: l._count.holidays,
        }))}
        geofence={geofence}
      />
    </div>
  )
}