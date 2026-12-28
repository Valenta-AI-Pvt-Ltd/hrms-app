// Working-day rules shared by the server and the browser (the leave form shows the same count
// the server will deduct). No database access here: lib/holidays.ts loads the data.

const DAY_MS = 86_400_000

export type HolidayEntry = {
  date: string // YYYY-MM-DD
  name: string
  locationId: string | null // null: everyone in the workspace
}

/** What a page or action needs to count days: weekend days (0 = Sunday) and holidays. */
export type CalendarData = { weekendDays: number[]; holidays: HolidayEntry[] }

/** The calendar as one employee sees it. */
export type DayContext = {
  weekend: Set<number>
  off: Map<string, string> // date -> holiday name, the holidays that are days off for this person
}

const iso = (d: Date) => d.toISOString().slice(0, 10)

/**
 * Narrows the workspace calendar to one employee. Workspace-wide holidays apply to everyone;
 * a location's holidays only to people at that location. Someone with no location gets only
 * the workspace-wide ones.
 */
export function contextFor(cal: CalendarData, locationId: string | null): DayContext {
  const off = new Map<string, string>()
  for (const h of cal.holidays) {
    if (h.locationId !== null && h.locationId !== locationId) continue
    off.set(h.date, h.name)
  }
  return { weekend: new Set(cal.weekendDays), off }
}

export type DayOff = { kind: "weekend" } | { kind: "holiday"; name: string } | null

/** Why a date (midnight UTC) is not a working day, or null when it is one. */
export function dayOff(ctx: DayContext, date: Date): DayOff {
  if (ctx.weekend.has(date.getUTCDay())) return { kind: "weekend" }
  const name = ctx.off.get(iso(date))
  return name ? { kind: "holiday", name } : null
}

export function isWorkingDay(ctx: DayContext, date: Date): boolean {
  return dayOff(ctx, date) === null
}

/** Working days from `from` to `to` inclusive, both midnight UTC. */
export function workingDays(ctx: DayContext, from: Date, to: Date): number {
  let n = 0
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) {
    if (isWorkingDay(ctx, new Date(t))) n++
  }
  return n
}

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
