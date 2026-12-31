import { joinedIn } from "@/lib/analytics/people"
import { monthStart } from "@/lib/analytics/period"
import type { Known } from "@/lib/forecast/build"
import type { Person } from "@/server/analytics/scope"

/* What the app already knows about the coming months, and how much of it a forecast does not expect already. Pure. */

const tenth = (v: number) => Math.round(v * 10) / 10

type Moves = { joining: number; leaving: number }[]
const monthName = (d: Date) => d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`

/**
 * People sure to join or leave in each coming month. The first month also counts who joined or left in its days
 * that have passed, because the history ends with the month before. A manager is not told here that somebody
 * resigned, so a team counts only exits that happened.
 */
export function knownMoves(g: { key: string; company: boolean; people: Person[]; managers: Set<string> }, joiners: { joiningDate: Date | null; reportingManagerId: string | null }[], ends: Date[], today: Date, isActive: (p: Person) => boolean): Moves {
  const team = g.key.startsWith("team:")
  return ends.map((e) => {
    const from = monthStart(e), within = (d: Date | null | undefined): d is Date => !!d && d >= from && d <= e
    const joining = joinedIn(g.people, from, e).length + joiners.filter((j) => within(j.joiningDate) && (g.company || g.managers.has(j.reportingManagerId ?? ""))).length
    const leaving = g.people.filter((p) => { const d = p.exitDate ?? (isActive(p) ? p.profile?.lastWorkingDay : null); return within(d) && (!team || d < today) }).length
    return { joining, leaving }
  })
}

/**
 * The forecast already expects some people to join and leave each month. Only what is known beyond that moves it:
 * 9 joiners booked in a month that usually brings 4 adds 5, and stays added in the months after.
 */
export function headcountKnown(ahead: number[], last: number, usualLeft: number[], moves: Moves, ends: Date[]): Known {
  let sum = 0, more = 0, fewer = 0
  const shift = ahead.map((v, i) => {
    const usualJoin = Math.max(0, v - (i ? ahead[i - 1] : last) + usualLeft[i])
    const up = Math.max(0, moves[i].joining - usualJoin), down = Math.max(0, moves[i].leaving - usualLeft[i])
    more += up; fewer += down
    return (sum += up - down)
  })
  if (Math.round(Math.abs(sum)) < 1 && Math.round(more) < 1 && Math.round(fewer) < 1) return null
  const end = Math.round(shift.at(-1)!), booked = moves.slice(0, ahead.length)
  const facts = [booked.some((m) => m.joining) && `${people(booked.reduce((n, m) => n + m.joining, 0))} joining`, booked.some((m) => m.leaving) && `${people(booked.reduce((n, m) => n + m.leaving, 0))} leaving`].filter(Boolean).join(" and ")
  return { shift, note: `The app already knows of ${facts} in these months, counting the days of this month that have passed. ${end ? `Where that is more than a usual month brings, the difference is counted: ${end > 0 ? "+" : ""}${end} by ${monthName(ends[ahead.length - 1])}.` : "Some months bring more joiners or leavers than usual. Over the whole period they balance out, so the forecast ends where it would anyway."}` }
}

/** No month is forecast below the people already known to leave in it. */
export function attritionKnown(moves: Moves, ends: Date[]): Known {
  const floor = moves.map((m) => m.leaving)
  const first = floor.findIndex((n) => n > 0)
  if (first < 0) return null
  return { floor, note: `${people(floor.reduce((a, b) => a + b, 0))} already ${floor.reduce((a, b) => a + b, 0) === 1 ? "has" : "have"} a last working day in the coming months, the first in ${monthName(ends[first])}. No month is forecast below the people known to leave in it.` }
}

/** Leave that is approved already will be taken, so a week is never forecast below it. */
export function leaveKnown(ahead: number[], approved: number[]): Known {
  const floor = ahead.map((_, i) => approved[i] ?? 0)
  const raised = floor.filter((f, i) => f > ahead[i]).length
  if (!floor.some((f) => f > 0)) return null
  return { floor, note: `${tenth(floor.reduce((a, b) => a + b, 0))} days of leave are approved already for these weeks. ${raised ? `In ${raised} ${raised === 1 ? "week" : "weeks"} that is more than usual, so the forecast was raised to it.` : "No week has more than the forecast expects."}` }
}
