import { DAY_MS, isoDay } from "@/lib/dates"

/* The period and filters of the analytics pages, read from the address. Pure, so the server and the filter bar agree. */

export const PRESETS = { "7": "Last 7 days", "30": "Last 30 days", "90": "Last 90 days", month: "This month", last: "Last month", year: "This year", m: "A month", y: "A year", own: "Own dates" } as const
export type Preset = keyof typeof PRESETS
export const MAX_PERIOD_DAYS = 366
/** How many years back a month or a year can be picked. */
export const YEARS_BACK = 9

export type Asked = Record<string, string | string[] | undefined>
export type Period = { preset: Preset; from: Date; to: Date; before: { from: Date; to: Date } } // before: as many days just before it

export const plusDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS)
export const daysIn = (p: { from: Date; to: Date }) => Math.round((p.to.getTime() - p.from.getTime()) / DAY_MS) + 1
export const monthStart = (d: Date, add = 0) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + add, 1))
export const monthEnd = (d: Date, add = 0) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + add + 1, 0))

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
function day(v: string | undefined): Date | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const d = new Date(`${v}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || isoDay(d) !== v ? null : d
}

/** The same stretch of the month or year before: as many days from its start, never past its end. */
const alike = (from: Date, end: Date, length: number) => { const to = plusDays(from, length - 1); return { from, to: to > end ? end : to } }

/** The period asked for, or the last 30 days when it is missing, wrong, too long or in the future. */
export function readPeriod(asked: Asked, today: Date): Period {
  const make = (preset: Preset, from: Date, to: Date): Period => {
    const length = daysIn({ from, to })
    return { preset, from, to, before: { from: plusDays(from, -length), to: plusDays(from, -1) } }
  }
  const p = one(asked.period)
  if (p === "7" || p === "90") return make(p, plusDays(today, 1 - Number(p)), today)
  if (p === "month") return make(p, monthStart(today), today)
  if (p === "last") return make(p, monthStart(today, -1), monthEnd(today, -1))
  if (p === "year") return make(p, new Date(Date.UTC(today.getUTCFullYear(), 0, 1)), today)
  // A month or a year: the current one ends today
  if (p === "m") {
    const m = one(asked.month)
    if (m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)) {
      const from = new Date(`${m}-01T00:00:00Z`)
      if (from <= today && from.getUTCFullYear() >= today.getUTCFullYear() - YEARS_BACK) { const end = monthEnd(from), to = end > today ? today : end; return { ...make(p, from, to), before: alike(monthStart(from, -1), monthEnd(from, -1), daysIn({ from, to })) } }
    }
  }
  if (p === "y") {
    const y = Number(one(asked.year))
    if (Number.isInteger(y) && y <= today.getUTCFullYear() && y >= today.getUTCFullYear() - YEARS_BACK) { const from = new Date(Date.UTC(y, 0, 1)), end = new Date(Date.UTC(y, 11, 31)), to = end > today ? today : end; return { ...make(p, from, to), before: alike(new Date(Date.UTC(y - 1, 0, 1)), new Date(Date.UTC(y - 1, 11, 31)), daysIn({ from, to })) } }
  }
  if (p === "own") {
    const [from, to] = [day(one(asked.from)), day(one(asked.to))]
    if (from && to && from <= to && to <= today && daysIn({ from, to }) <= MAX_PERIOD_DAYS) return make(p, from, to)
  }
  return make("30", plusDays(today, -29), today)
}

export const TYPES = { FULL_TIME: "Full time", PART_TIME: "Part time", CONTRACT: "Contract", INTERN: "Intern", CONSULTANT: "Consultant" } as const
export type Filters = { department: string; location: string; type: keyof typeof TYPES | ""; manager: string } // ids; empty: all

export function readFilters(asked: Asked): Filters {
  const id = (k: string) => { const v = one(asked[k]) ?? ""; return /^[A-Za-z0-9_-]{1,60}$/.test(v) ? v : "" }
  const type = one(asked.type) ?? ""
  return { department: id("department"), location: id("location"), manager: id("manager"), type: type in TYPES ? (type as Filters["type"]) : "" }
}
