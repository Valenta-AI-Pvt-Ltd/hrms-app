// Pure rules for time logs. No database access here.
export const DAY_MINUTES = 24 * 60
export const WEEKS_BACK = 12 // the same limit as timesheets

/** A stopped timer counts at least a minute and at most a day. */
export const minutesBetween = (start: Date, end: Date) => Math.min(DAY_MINUTES, Math.max(1, Math.round((end.getTime() - start.getTime()) / 60000)))

/** Timesheets work in quarters of an hour. Anything logged counts as at least one. */
export const toQuarters = (minutes: number) => Math.max(0.25, Math.round(minutes / 15) / 4)

type Entry = { project: string; date: string; hours: number }

/**
 * Puts logged time into a week's timesheet entries. For one project on one day the higher number
 * wins, so doing it twice adds nothing and hours typed in by hand are never lowered.
 */
export function mergeIntoSheet(sheet: Entry[], logs: { project: string; date: string; minutes: number }[]): Entry[] {
  const key = (e: { project: string; date: string }) => `${e.date}|${e.project}`
  const hours = new Map<string, Entry>()
  for (const e of sheet) {
    const now = hours.get(key(e))
    hours.set(key(e), { ...e, hours: (now?.hours ?? 0) + e.hours })
  }
  const logged = new Map<string, { project: string; date: string; minutes: number }>()
  for (const l of logs) logged.set(key(l), { ...l, minutes: (logged.get(key(l))?.minutes ?? 0) + l.minutes })
  for (const [k, l] of logged) hours.set(k, { project: l.project, date: l.date, hours: Math.max(hours.get(k)?.hours ?? 0, toQuarters(l.minutes)) })
  return [...hours.values()]
}
