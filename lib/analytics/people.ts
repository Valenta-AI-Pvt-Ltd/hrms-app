import { DAY_MS } from "@/lib/dates"
import { daysIn, monthEnd, plusDays } from "@/lib/analytics/period"

/* Headcount, joining and leaving, from join and exit dates. Pure rules, no database. */

export type Stay = { joinDate: Date | null; exitDate: Date | null }
export const MIN_FOR_RATE = 10 // people; a leaving rate of a smaller group points at single persons
export const MIN_IN_GROUP = 5 // people; for personal details such as gender

/** Works here on that day: the last day still counts, as on the Attendance page. Without a join date: since ever. */
export const employedOn = (p: Stay, day: Date) => (!p.joinDate || p.joinDate <= day) && (!p.exitDate || p.exitDate >= day)
export const headcountOn = (people: Stay[], day: Date) => people.reduce((n, p) => n + (employedOn(p, day) ? 1 : 0), 0)
const inside = (d: Date | null, from: Date, to: Date) => !!d && d >= from && d <= to
export const joinedIn = <T extends Stay>(people: T[], from: Date, to: Date) => people.filter((p) => inside(p.joinDate, from, to))
export const leftIn = <T extends Stay>(people: T[], from: Date, to: Date) => people.filter((p) => inside(p.exitDate, from, to))

/** The last day of each month up to `to`; the last one is `to` itself. */
export function monthEnds(to: Date, count: number): Date[] {
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? to : monthEnd(to, i - count + 1)))
}

export function averageHeadcount(people: Stay[], from: Date, to: Date): number {
  const points = [plusDays(from, -1)]
  for (let m = monthEnd(from); m < to; m = monthEnd(m, 1)) points.push(m)
  points.push(to)
  return points.reduce((n, d) => n + headcountOn(people, d), 0) / points.length
}

export function movement(people: Stay[], from: Date, to: Date) {
  const start = plusDays(from, -1)
  const before = headcountOn(people, start)
  const now = headcountOn(people, to)
  const left = leftIn(people, start, plusDays(to, -1)).length // their last day is still a day of work
  const average = averageHeadcount(people, from, to)
  const here = people.filter((p) => employedOn(p, start))
  return {
    before, now, average,
    growth: before ? ((now - before) / before) * 100 : null,
    retention: here.length ? (here.filter((p) => employedOn(p, to)).length / here.length) * 100 : null,
    attrition: average ? (left / average) * 100 * (365 / daysIn({ from, to })) : null, // as a yearly rate
  }
}

export const TENURE = [["Under 1 year", 1], ["1 to 2", 2], ["2 to 3", 3], ["3 to 5", 5], ["5 to 10", 10], ["10 and more", Infinity]] as const
export const yearsHere = (joined: Date, today: Date) => Math.max(0, (today.getTime() - joined.getTime()) / DAY_MS / 365.25)

/** How many values fall into each step. A step holds values below its limit. */
export function steps(values: number[], limits: readonly (readonly [string, number])[]) {
  const count = limits.map(() => 0)
  for (const v of values) count[limits.findIndex(([, max]) => v < max)]++
  return limits.map(([label], i) => ({ label, count: count[i] }))
}

/** Biggest first; everything after the first `keep` becomes Other. */
export function topGroups<T extends { label: string; count: number }>(groups: T[], keep = 6): (T | { label: string; count: number })[] {
  const sorted = groups.filter((g) => g.count > 0).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
  if (sorted.length <= keep) return sorted
  return [...sorted.slice(0, keep - 1), { label: "Other", count: sorted.slice(keep - 1).reduce((n, g) => n + g.count, 0) }]
}

export function groupBy<T, K>(list: T[], key: (t: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>()
  for (const t of list) { const k = key(t); const g = out.get(k); if (g) g.push(t); else out.set(k, [t]) }
  return out
}
