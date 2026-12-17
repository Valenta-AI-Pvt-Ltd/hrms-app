import "server-only"
import type { Actor } from "@/lib/access"
import { DAY_MS, isoDay } from "@/lib/dates"
import { unscopedPrisma } from "@/lib/prisma"

export type HolidayCard = { date: string; name: string; optional: boolean; where: string | null; past: boolean; next: string | null }
export type HolidayList = { countries: string[]; country: string | null; years: number[]; year: number; cards: HolidayCard[] }

/**
 * The holidays of one country and year. A holiday without a location is for everybody, so it is
 * in every country. The same holiday at several locations is one card; `where` names the locations
 * when it is not for the whole country. Opens on this person's own country and the current year.
 */
export async function holidayList(actor: Actor, today: Date, asked: { country?: string; year?: string }): Promise<HolidayList> {
  const { orgId } = actor
  const [locations, all, me] = await Promise.all([
    unscopedPrisma.location.findMany({ where: { orgId }, select: { id: true, name: true, country: true }, orderBy: { name: "asc" } }),
    unscopedPrisma.holiday.findMany({ where: { orgId }, select: { date: true, name: true, isOptional: true, locationId: true }, orderBy: [{ date: "asc" }, { name: "asc" }] }),
    actor.employeeId ? unscopedPrisma.employee.findFirst({ where: { id: actor.employeeId, orgId }, select: { location: { select: { country: true } } } }) : null,
  ])
  const countries = [...new Set(locations.map((l) => l.country))].sort()
  const country = countries.find((c) => c === asked.country) ?? me?.location?.country ?? countries[0] ?? null
  const here = locations.filter((l) => l.country === country)

  const thisYear = today.getUTCFullYear()
  const years = [...new Set([thisYear, ...all.map((h) => h.date.getUTCFullYear())])].sort()
  const year = years.find((y) => String(y) === asked.year) ?? thisYear

  const merged = new Map<string, { date: Date; name: string; optional: boolean; places: string[] | null }>()
  for (const h of all) {
    const place = h.locationId ? here.find((l) => l.id === h.locationId) : null
    if (h.locationId && !place) continue
    const key = `${isoDay(h.date)}|${h.name.toLowerCase()}|${h.isOptional}`
    const m = merged.get(key) ?? { date: h.date, name: h.name, optional: h.isOptional, places: [] }
    m.places = place && m.places ? [...m.places, place.name] : null // null: everybody
    merged.set(key, m)
  }
  const list = [...merged.values()]
  const next = list.find((h) => !h.optional && h.date >= today)
  const days = next ? Math.round((next.date.getTime() - today.getTime()) / DAY_MS) : 0
  return {
    countries, country, years, year,
    cards: list
      .filter((h) => h.date.getUTCFullYear() === year)
      .map((h) => ({
        date: isoDay(h.date),
        name: h.name,
        optional: h.optional,
        where: h.places && h.places.length < here.length ? h.places.join(", ") : null,
        past: h.date < today,
        next: h === next ? (days === 0 ? "Today" : days === 1 ? "Next holiday, tomorrow" : `Next holiday, in ${days} days`) : null,
      })),
  }
}
