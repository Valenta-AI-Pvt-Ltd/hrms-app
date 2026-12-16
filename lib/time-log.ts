// Pure rules for time logs and the timesheets made of them. No database access here.
import { zonedParts } from "@/lib/dates"

export const DAY_MINUTES = 24 * 60
export const WEEKS_BACK = 12 // how far back a person can still log time and send a day
export const BREAK = "Break" // the project name of a break: never billable, no client

/** A stopped timer counts at least a minute and at most a day. */
export const minutesBetween = (start: Date, end: Date) => Math.min(DAY_MINUTES, Math.max(1, Math.round((end.getTime() - start.getTime()) / 60000)))

/** 584 minutes → "9:44" */
export const duration = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`

/** "09:44" → 584. Anything else is null. */
export function clockMinutes(clock: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/** "09:44" of a moment, in the workspace's time zone. */
export function clockOf(moment: Date, timeZone: string): string {
  const { hour, minute } = zonedParts(timeZone, moment)
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
}

/** The moment a wall clock in the time zone shows this many minutes after midnight on a calendar day. */
export function momentAt(day: Date, minutes: number, timeZone: string): Date {
  const wanted = day.getTime() + minutes * 60000
  let t = wanted
  // The second round corrects days on which the clock changes
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(timeZone, new Date(t))
    t += wanted - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
  }
  return new Date(t)
}

type Span = { startedAt: Date | null; minutes: number | null }

/** Whether two pieces of work share time. Typed hours have no start, so they never clash. */
export function overlaps(a: Span, b: Span): boolean {
  if (!a.startedAt || !b.startedAt || a.minutes === null || b.minutes === null) return false
  // A timer starts at any second, so compare whole minutes
  const from = (s: Span) => Math.floor(s.startedAt!.getTime() / 60000)
  return from(a) < from(b) + b.minutes && from(b) < from(a) + a.minutes
}
