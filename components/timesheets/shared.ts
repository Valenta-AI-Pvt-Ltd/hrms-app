/** One day's hours on one project, as saved in a timesheet. */
export type LoggedEntry = { date: string; project: string; hours: number; submitted: boolean }

export const DAY = 86400000

/** 9.37 hours → "09:22" */
export const hhmm = (hours: number) => {
  const m = Math.max(0, Math.round(hours * 60))
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
}

export const utc = (iso: string) => new Date(iso + "T00:00:00Z")
export const fmtDate = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  utc(iso).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" })
export const isoOf = (t: number) => new Date(t).toISOString().slice(0, 10)

/** Hours per project, biggest first. */
export function byProject(entries: LoggedEntry[]) {
  const map = new Map<string, { project: string; hours: number; first: string; last: string; days: Set<string> }>()
  for (const e of entries) {
    const p = map.get(e.project) ?? { project: e.project, hours: 0, first: e.date, last: e.date, days: new Set<string>() }
    p.hours += e.hours
    if (e.date < p.first) p.first = e.date
    if (e.date > p.last) p.last = e.date
    p.days.add(e.date)
    map.set(e.project, p)
  }
  return [...map.values()].sort((a, b) => b.hours - a.hours)
}

/** Steel blue shades for projects, in order. */
export const PROJECT_TONES = [
  "border-brand bg-brand-tint text-brand-dark",
  "border-teal-500 bg-teal-50 text-teal-900",
  "border-indigo-400 bg-indigo-50 text-indigo-900",
  "border-amber-400 bg-amber-50 text-amber-900",
  "border-sky-400 bg-sky-50 text-sky-900",
  "border-slate-400 bg-slate-50 text-slate-800",
]
