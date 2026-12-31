import { accuracyOf, forecast } from "@/lib/forecast/engine"
import { METRICS, type Made, type Metric, type Point, type StoredForecast } from "@/lib/forecast/types"
import { say } from "@/lib/forecast/words"

/* From a series of real numbers to a stored forecast, or to a clear reason why there is none. No database. */

/** The least history, in steps, and how far ahead at most. */
export const LEAST: Record<Metric, { steps: number; name: string; perMonth: number; most: number; season?: number }> = {
  headcount: { steps: 12, name: "months", perMonth: 1, most: 12, season: 12 },
  attrition: { steps: 24, name: "months", perMonth: 1, most: 12, season: 12 },
  attendance: { steps: 60, name: "working days", perMonth: 21, most: 60 },
  leave: { steps: 26, name: "weeks", perMonth: 4.35, most: 26, season: 52 },
}
export const LEAST_EXITS = 30
const LEAST_PEOPLE = 10
export const LEAST_FOR_ATTRITION = 25 // people in a department; fewer would point at single persons
export const bigEnough = (metric: Metric, company: boolean, people: number) => company || people >= (metric === "attrition" ? LEAST_FOR_ATTRITION : LEAST_PEOPLE)

const NAMES: Record<Metric, string> = { headcount: "headcount", attrition: "the number of people leaving", attendance: "attendance", leave: "leave" }
const RISKS: Record<Metric, string> = {
  headcount: "It does not know about plans that are not in the system, such as a new office or a hiring freeze.",
  attrition: "It is about the group and does not say who will leave. Small numbers jump from month to month.",
  attendance: "It does not know about events that are not in the system, such as a strike, bad weather or an unplanned day off.",
  leave: "It counts approved leave only. Leave that is asked for late, or before a long weekend, can change a week a lot.",
}

/**
 * What the app already knows about the coming steps. `shift` moves a step and everything after it (people joining or
 * leaving beyond what a usual month brings). `floor` is the least a step can be (leave approved already). Null: nothing.
 */
export type Known = { shift?: number[]; floor?: number[]; note: string } | null

/** Moves the forecast by what is known, keeping the range in order and never below what is certain. */
export function withKnown<A extends { value: number; low80: number; high80: number; low95: number; high95: number }>(ahead: A[], k: Known): A[] {
  if (!k) return ahead
  return ahead.map((a, i) => {
    const s = k.shift?.[i] ?? 0, f = k.floor?.[i] ?? -Infinity
    const value = Math.max(a.value + s, f), low80 = Math.max(a.low80 + s, f), low95 = Math.min(low80, Math.max(a.low95 + s, f))
    const high80 = Math.max(a.high80 + s, value), high95 = Math.max(a.high95 + s, high80)
    return { ...a, value, low80, low95, high80, high95 }
  })
}

/** `skip`: days that are not real numbers (filled in) or have none (holidays). They are used to calculate and never shown. */
export function build(metric: Metric, points: Point[], future: string[], o: { today: Date; season?: number; missing?: number; planned?: StoredForecast["planned"]; extra?: (ahead: number[]) => StoredForecast["extra"]; known?: (ahead: number[]) => Known; skip?: Set<string> }): Made {
  const least = LEAST[metric], y = points.map((p) => p.value), n = y.length
  if (n < least.steps) {
    const ready = new Date(Date.UTC(o.today.getUTCFullYear(), o.today.getUTCMonth() + Math.ceil((least.steps - n) / least.perMonth), 1))
    return { status: "NOT_ENOUGH", message: `There are ${n} of the ${least.steps} ${least.name} this forecast needs. It may be ready around ${ready.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}.` }
  }
  if (metric === "attrition") {
    const exits = y.reduce((a, b) => a + b, 0)
    if (exits < LEAST_EXITS) return { status: "NOT_ENOUGH", message: `${exits} people left in ${n} months. This forecast needs at least ${LEAST_EXITS} to say something useful.` }
  }
  if ((o.missing ?? 0) > n * 0.1) return { status: "NOT_ENOUGH", message: `${o.missing} of ${n} days have no attendance at all. More than one in ten missing makes a forecast unreliable.` }

  const days = future.slice(0, Math.min(least.most, Math.floor(n / 2)))
  const season = o.season ?? least.season
  const r = forecast(y, days.length, { season, min: 0, ...(metric === "attendance" ? { max: 100 } : {}) })
  if (!r) return { status: "NOT_ENOUGH", message: "There is not enough history to test a forecast on the past." }
  // The history says what usually happens. Facts already in the app say what will happen anyway.
  const known = o.known?.(r.ahead.map((a) => a.value)) ?? null
  const moved = withKnown(r.ahead, known)

  const used = r.tried[0], accuracy = accuracyOf(used, metric)
  const step = { month: "month", week: "week", day: "day" }[METRICS[metric].step]
  const third = Math.max(1, Math.floor(n / 3)), avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length
  const [then, now] = [avg(y.slice(0, third)), avg(y.slice(-third))]
  const saw = metric === "headcount" ? `Headcount went from ${say(metric, y[0])} to ${say(metric, y[n - 1])} in ${n} months.` : `The average was ${say(metric, then)} per ${step} in the first third of the data and ${say(metric, now)} in the last third.`
  const cycle = season === 12 ? "yearly" : season === 52 ? "yearly" : "weekly"
  const off = metric === "attendance" ? `${say(metric, used.mae).replace("%", "")} points` : metric === "leave" ? `${say(metric, used.mae)} days` : `${Math.max(0.1, Math.round(used.mae * 10) / 10)} people`
  const first = moved[0]
  const ahead = moved.map((a, i) => ({ day: days[i], value: tidy(a.value), low80: tidy(a.low80), high80: tidy(a.high80), low95: tidy(a.low95), high95: tidy(a.high95) }))
  return {
    status: "READY", method: used.method, accuracy,
    result: {
      version: 1, actual: points.filter((p) => !o.skip?.has(p.day)).map((p) => ({ day: p.day, value: tidy(p.value) })), ahead: ahead.filter((a) => !o.skip?.has(a.day)), planned: o.planned ?? [], tried: r.tried, rounds: r.rounds, season: r.season,
      ...(o.extra ? { extra: o.extra(moved.map((a) => a.value)) } : {}),
      ...(known ? { known: true } : {}),
      explain: [
        { question: "How was this made?", answer: `${used.method}. It uses ${n} ${least.name} of ${NAMES[metric]} from this app.` },
        { question: "Why this method?", answer: used.baseline ? `We tried ${r.tried.length} methods on your past data. None was clearly better than this simple one.` : `It had the smallest error of the ${r.tried.length} we tried on your past data.` },
        { question: "What did it see?", answer: saw },
        { question: "Is there a pattern that repeats?", answer: r.season ? `Yes, a ${cycle} one, and the forecast uses it.` : season && n < season * 2 + 6 ? `Not known yet. Looking for a ${cycle} pattern needs at least ${season === 12 ? "30 months" : season === 52 ? "110 weeks" : `${season * 2 + 6} working days`}.` : `No ${cycle} pattern that makes the forecast better.` },
        ...(known ? [{ question: "What does it know already?", answer: known.note }] : []),
        { question: "How sure is it?", answer: `In 8 of 10 cases, the next ${step} is between ${say(metric, first.low80)} and ${say(metric, first.high80)}. Further ahead it is less sure.` },
        { question: "How good was it before?", answer: `In ${r.rounds} tests on past data, it was off by ${off} on average.` },
        { question: "What can go wrong?", answer: RISKS[metric] },
      ],
    },
  }
}
const tidy = (v: number) => Math.round(v * 10) / 10
