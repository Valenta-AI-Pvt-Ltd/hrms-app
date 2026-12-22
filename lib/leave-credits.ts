// Extra leave days: granted by a manager, or comp off for working on a day off. Pure rules, no database.
import { isWorkingDay, type DayContext } from "@/lib/calendar"
import { partOn, type Span } from "@/lib/leave-fields"

export const COMP_OFF_CODE = "COMPOFF" // the leave type the app makes for comp off; letters and numbers only, as in Settings
export const MAX_GRANT_DAYS = 10
export const MAX_GRANT_MONTHS = 12
export const COMP_OFF_ASK_DAYS = 60 // how long after the worked day it can be asked for
export const COMP_OFF_VALID_DAYS = 90 // counted from the worked day

export type Credit = { id: string; employeeId: string; leaveTypeId: string; days: number; startsOn: Date; validUntil: Date }
export type LeaveDay = { day: Date; part: number } // part: 1, or 0.5 for a half day
export type TakenLeave = { employeeId: string; leaveTypeId: string; days: LeaveDay[] }
export type CreditState<C extends Credit> = C & {
  taken: number
  takenIn: Map<number, number> // per year of the leave
  left: number // 0 after the last day
}

/**
 * The single days of a leave, so that each one can be checked against the dates of a grant. When the
 * calendar changed after the request and has fewer working days now, every day of the range counts.
 */
export function leaveDays(calendar: DayContext, from: Date, to: Date, days: number, halves: Omit<Span, "fromDate" | "toDate"> = {}): LeaveDay[] {
  const all: Date[] = []
  for (let t = from.getTime(); t <= to.getTime(); t += 86_400_000) all.push(new Date(t))
  const working = all.filter((d) => isWorkingDay(calendar, d))
  const parts: LeaveDay[] = []
  let need = days
  for (const day of working.length >= days ? working : all) {
    if (need <= 0) break
    // The first and last day can be half days
    const size = partOn({ fromDate: from, toDate: to, ...halves }, day) === "full" ? 1 : 0.5
    parts.push({ day, part: Math.min(size, need) })
    need -= size
  }
  return parts
}

/**
 * Works out which leave used which extra days. A leave day can only use extra days that are valid on
 * that day. It takes the ones that end first and only then the normal balance, so as little as
 * possible is lost. Leave is everything approved or waiting.
 */
export function shareCredits<C extends Credit>(credits: C[], leaves: TakenLeave[], today: Date): CreditState<C>[] {
  const states = credits.map((c): CreditState<C> => ({ ...c, taken: 0, takenIn: new Map(), left: c.days }))
  const byEnd = [...states].sort((a, b) => a.validUntil.getTime() - b.validUntil.getTime())
  const days = leaves.flatMap((l) => l.days.map((d) => ({ ...d, employeeId: l.employeeId, leaveTypeId: l.leaveTypeId })))
  for (const d of days.sort((a, b) => a.day.getTime() - b.day.getTime())) {
    let need = d.part
    const year = d.day.getUTCFullYear()
    for (const c of byEnd) {
      if (need <= 0) break
      if (c.employeeId !== d.employeeId || c.leaveTypeId !== d.leaveTypeId || d.day < c.startsOn || d.day > c.validUntil) continue
      const n = Math.min(need, c.left)
      if (n <= 0) continue
      c.left -= n
      c.taken += n
      c.takenIn.set(year, (c.takenIn.get(year) ?? 0) + n)
      need -= n
    }
  }
  for (const c of states) if (c.validUntil < today) c.left = 0
  return states
}

type Whose = { employeeId: string; leaveTypeId: string }
const of = <C extends Credit>(credits: CreditState<C>[], w: Whose) => credits.filter((c) => c.employeeId === w.employeeId && c.leaveTypeId === w.leaveTypeId)

/** Extra days taken by this person's leave of one type and year. */
export const takenIn = (credits: CreditState<Credit>[], w: Whose, year: number) => of(credits, w).reduce((n, c) => n + (c.takenIn.get(year) ?? 0), 0)

/** Extra days this person can still take in a year. */
export const openIn = (credits: CreditState<Credit>[], w: Whose, year: number) =>
  of(credits, w)
    .filter((c) => c.startsOn.getUTCFullYear() <= year && c.validUntil.getUTCFullYear() >= year)
    .reduce((n, c) => n + c.left, 0)
