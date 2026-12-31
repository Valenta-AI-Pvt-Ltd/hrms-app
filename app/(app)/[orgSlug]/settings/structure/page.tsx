import Link from "next/link"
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
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center gap-3">
        <Link href={`/${orgSlug}/settings`} className="text-sm text-gray-500 hover:text-ink">← Settings</Link>
        <span className="text-gray-300">/</span>
        <span className="text-sm font-medium">Departments and locations</span>
      </div>
      <Structure
        orgSlug={orgSlug}
        departments={departments.map((d) => ({
          id: d.id, name: d.name, code: d.code,
          people: d._count.employees, children: d._count.children, postings: d._count.jobPostings,
        }))}
        locations={locations.map((l) => ({
          id: l.id, name: l.name, city: l.city, country: l.country, timezone: l.timezone,
          state: l.state, latitude: l.latitude, longitude: l.longitude, radiusM: l.radiusM,
          people: l._count.employees, holidays: l._count.holidays,
        }))}
        geofence={geofence}
      />
    </div>
  )
}