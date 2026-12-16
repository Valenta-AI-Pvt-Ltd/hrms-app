// Calendar dates in a workspace's time zone.
//
// Date columns (attendance date, leave from/to, timesheet week) store a calendar day as
// midnight UTC. These helpers turn "now" into that form using the workspace's time zone,
// so "today" means the workspace's today wherever the server runs.
//
// Pure functions with no server imports, so they can be unit tested and used anywhere.
// The `now` parameter exists for tests; application code leaves it out.

export const DAY_MS = 86_400_000

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
    formatters.set(timeZone, f)
  }
  return f
}

export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number }

/** The wall-clock date and time in a time zone. month is 1 to 12. */
export function zonedParts(timeZone: string, now: Date = new Date()): ZonedParts {
  const parts: Record<string, number> = {}
  for (const p of formatter(timeZone).formatToParts(now)) {
    if (p.type !== "literal") parts[p.type] = Number(p.value)
  }
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour % 24, minute: parts.minute }
}

/** Today's calendar date in the time zone, as midnight UTC (the form date columns use). */
export function orgToday(timeZone: string, now: Date = new Date()): Date {
  const { year, month, day } = zonedParts(timeZone, now)
  return new Date(Date.UTC(year, month - 1, day))
}

/** The current year in the time zone. Leave balances are kept per calendar year. */
export function orgYear(timeZone: string, now: Date = new Date()): number {
  return zonedParts(timeZone, now).year
}

/** The current hour (0 to 23) in the time zone, for greetings. */
export function orgHour(timeZone: string, now: Date = new Date()): number {
  return zonedParts(timeZone, now).hour
}

/** The first day of the current month in the time zone, as midnight UTC. */
export function orgMonthStart(timeZone: string, now: Date = new Date()): Date {
  const { year, month } = zonedParts(timeZone, now)
  return new Date(Date.UTC(year, month - 1, 1))
}

/** "YYYY-MM" for the current month in the time zone. */
export function orgMonthKey(timeZone: string, now: Date = new Date()): string {
  const { year, month } = zonedParts(timeZone, now)
  return `${year}-${String(month).padStart(2, "0")}`
}

/** Monday of the week containing a calendar date (midnight UTC in, midnight UTC out). */
export function mondayOf(day: Date): Date {
  const offset = (day.getUTCDay() + 6) % 7 // Monday = 0
  return new Date(day.getTime() - offset * DAY_MS)
}

/** Monday of the current week in the time zone, as midnight UTC. */
export function orgWeekStart(timeZone: string, now: Date = new Date()): Date {
  return mondayOf(orgToday(timeZone, now))
}

/** "YYYY-MM-DD" for a calendar date stored as midnight UTC. */
export function isoDay(day: Date): string {
  return day.toISOString().slice(0, 10)
}

/** "9:05 AM" for a moment in time, shown in the workspace's time zone. */
export function formatTime(moment: Date, timeZone: string): string {
  return moment.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone })
}
