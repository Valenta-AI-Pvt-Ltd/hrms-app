import "server-only"
import type { Prisma, PrismaClient } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import { contextFor, type CalendarData, type DayContext } from "@/lib/calendar"

export * from "@/lib/calendar"

/**
 * The workspace calendar for a date range: weekend days from settings and every holiday in
 * the range (all locations). One query per request, however many days are checked.
 */
export async function loadCalendar(orgId: string, from: Date, to: Date, db: PrismaClient | Prisma.TransactionClient = unscopedPrisma): Promise<CalendarData> {
  const [{ weekendDays }, rows] = await Promise.all([
    getOrgSettings(orgId),
    db.holiday.findMany({
      where: { orgId, date: { gte: from, lte: to } },
      select: { date: true, name: true, locationId: true, isOptional: true },
      orderBy: { date: "asc" },
    }),
  ])
  return {
    weekendDays,
    holidays: rows.map((h) => ({
      date: h.date.toISOString().slice(0, 10),
      name: h.name,
      locationId: h.locationId,
      isOptional: h.isOptional,
    })),
  }
}

/** One employee's calendar for a range (their location's holidays plus workspace-wide ones). */
export async function employeeContext(orgId: string, employeeId: string, from: Date, to: Date): Promise<DayContext> {
  const [cal, emp] = await Promise.all([
    loadCalendar(orgId, from, to),
    unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { locationId: true } }),
  ])
  return contextFor(cal, emp?.locationId ?? null)
}
