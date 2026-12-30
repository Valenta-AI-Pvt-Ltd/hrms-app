import { round } from "@/lib/analytics/view"

/* Short sentences about what stands out. Fixed rules on the same figures as the charts: they say what changed, never why, and name nobody. */

export type Insight = { level: "warning" | "info"; text: string; page: "workforce" | "attendance" | "leave" }
export type Facts = {
  days: string // "the previous 30 days"
  attendance?: { now: number | null; before: number | null; workingDays: number; workingDaysBefore: number }
  departments?: { name: string; people: number; absence: number | null }[] // absences per 100 expected days
  absence?: number | null // of everybody
  requests?: { now: number; before: number }
  exits?: { now: number; before: number } // last 3 months, and the 3 before
  shrinking?: { name: string; before: number; now: number; joined: number }[] // over 3 months
  waiting?: { late: number; days: number }
  away?: { day: string; team: string; away: number; people: number } | null // the coming day with most people on leave
}

export function insights(f: Facts): Insight[] {
  const out: Insight[] = []
  const add = (level: Insight["level"], page: Insight["page"], text: string) => out.push({ level, page, text })
  if (f.away && f.away.people >= 10 && f.away.away / f.away.people >= 0.2) add("warning", "leave", `On ${f.away.day}, ${f.away.away} of ${f.away.people} people in ${f.away.team} are on leave.`)
  if (f.waiting && f.waiting.late >= 5) add("warning", "leave", `${f.waiting.late} leave requests have waited more than ${f.waiting.days} days.`)
  const a = f.attendance
  if (a && a.now !== null && a.before !== null && a.workingDays >= 10 && a.workingDaysBefore >= 10 && a.before - a.now >= 3)
    add("warning", "attendance", `Attendance was ${round(a.now, 0)}%, down from ${round(a.before, 0)}% in ${f.days}.`)
  if (f.exits && f.exits.now >= 3 && f.exits.now > f.exits.before) add("warning", "workforce", `${f.exits.now} people left in the last 3 months. In the 3 months before, ${f.exits.before} left.`)
  const total = f.absence
  if (total) {
    const worst = (f.departments ?? []).filter((d) => d.people >= 10 && d.absence !== null && d.absence >= total * 1.5).sort((x, y) => y.absence! - x.absence!)[0]
    if (worst) add("warning", "attendance", `${worst.name} had ${round(worst.absence)} absences per 100 expected days. Overall there were ${round(total)}.`)
  }
  for (const d of f.shrinking ?? []) if (d.joined === 0 && d.before >= 5 && (d.before - d.now) / d.before >= 0.1) add("info", "workforce", `${d.name} went from ${d.before} to ${d.now} people in 3 months. Nobody joined.`)
  if (f.requests && f.requests.now - f.requests.before >= 5 && f.requests.now >= f.requests.before * 1.25) add("info", "leave", `${f.requests.now} leave requests, up from ${f.requests.before} in ${f.days}.`)
  return out.slice(0, 5)
}
