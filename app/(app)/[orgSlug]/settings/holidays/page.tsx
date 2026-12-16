import { CalendarHeart } from "lucide-react"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { orgYear } from "@/lib/dates"
import { HolidaySettings } from "@/components/settings/holidays"

export const metadata = { title: "Holidays and working week" }

export default async function HolidaysPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ year?: string }>
}) {
  const { orgSlug } = await params
  const sp = await searchParams
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const { timezone, weekendDays } = await getOrgSettings(actor.orgId)
  const thisYear = orgYear(timezone)
  const asked = Number(sp.year)
  const year = Number.isInteger(asked) && asked >= thisYear - 1 && asked <= thisYear + 2 ? asked : thisYear

  const [holidays, locations, previousCount] = await Promise.all([
    unscopedPrisma.holiday.findMany({
      where: { orgId: actor.orgId, date: { gte: new Date(Date.UTC(year, 0, 1)), lte: new Date(Date.UTC(year, 11, 31)) } },
      select: { id: true, date: true, name: true, isOptional: true, location: { select: { id: true, name: true } } },
      orderBy: [{ date: "asc" }, { name: "asc" }],
    }),
    unscopedPrisma.location.findMany({ where: { orgId: actor.orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    unscopedPrisma.holiday.count({
      where: { orgId: actor.orgId, date: { gte: new Date(Date.UTC(year - 1, 0, 1)), lte: new Date(Date.UTC(year - 1, 11, 31)) } },
    }),
  ])

  return (
    <>
      <SettingsHeader
        icon={CalendarHeart}
        title="Holidays and working week"
        description="Weekend days and holidays are not counted when leave is taken, and nobody is expected to check in on them. A holiday with no location applies to everyone; a location’s holiday only to people based there."
      />
      <HolidaySettings
        orgSlug={orgSlug}
        year={year}
        minYear={thisYear - 1}
        maxYear={thisYear + 2}
        weekendDays={weekendDays}
        locations={locations}
        previousYearCount={previousCount}
        holidays={holidays.map((h) => ({
          id: h.id,
          date: h.date.toISOString().slice(0, 10),
          name: h.name,
          isOptional: h.isOptional,
          location: h.location?.name ?? null,
        }))}
      />
    </>
  )
}
