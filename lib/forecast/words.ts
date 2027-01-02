import { METRICS, type Ahead, type Metric, type Point, type StoredForecast } from "@/lib/forecast/types"

/* What a forecast says in words, and which part of it is shown. Pure, so the page, the overview and the file agree. */

const n0 = (v: number) => Math.round(v).toLocaleString("en-IN")
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString("en-IN")
const average = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length
const DAY = 86_400_000

/** A number of this kind of forecast: whole people, but "1.8 leaving a month". */
export const say = (metric: Metric, v: number) => (metric === "attendance" ? `${n1(v)}%` : metric === "headcount" || v >= 100 ? n0(v) : n1(v))

/** The first `count` months or weeks. Days are counted in calendar weeks, because holidays are left out. */
export function cut<T extends Point>(metric: Metric, list: T[], count: number): T[] {
  if (METRICS[metric].step !== "day") return list.slice(0, count)
  const end = list.length ? Date.parse(list[0].day) + count * 7 * DAY : 0
  return list.filter((p) => Date.parse(p.day) < end)
}
/** Whether the forecast reaches that far. A week of holidays at the end does not matter. */
export function reaches(metric: Metric, list: Point[], count: number): boolean {
  if (METRICS[metric].step !== "day") return list.length >= count
  return list.length > 0 && Date.parse(list.at(-1)!.day) >= Date.parse(list[0].day) + (count * 7 - 10) * DAY
}
/** The choice asked for when the forecast reaches it, otherwise the longest one up to the second. */
export function chosenAhead(metric: Metric, list: Point[], asked?: string): number {
  const open = METRICS[metric].ahead.filter((c) => reaches(metric, list, c)) as number[]
  if (open.includes(Number(asked))) return Number(asked)
  return open.length ? open[Math.min(1, open.length - 1)] : METRICS[metric].ahead[0]
}
export const aheadName = (metric: Metric, count: number) => `${count} ${METRICS[metric].step === "month" ? "months" : "weeks"}`

export function inShort(metric: Metric, shown: Ahead[], date: (day: string) => string): string {
  const last = shown.at(-1)
  if (!last) return ""
  if (metric === "headcount") return `About ${n0(last.value)} people by ${date(last.day)}, likely between ${n0(last.low80)} and ${n0(last.high80)}.`
  const v = say(metric, average(shown.map((p) => p.value))), low = say(metric, average(shown.map((p) => p.low80))), high = say(metric, average(shown.map((p) => p.high80)))
  if (metric === "attrition") return `About ${v} people are expected to leave per month. A single month is likely between ${low} and ${high}.`
  if (metric === "attendance") return `About ${v} of people are expected on a usual working day. A single day is likely between ${low} and ${high}.`
  return `About ${v} days of leave are expected per week. A single week is likely between ${low} and ${high}.`
}

/** What really happened on the days an earlier forecast was about. */
export function compared(old: StoredForecast, actual: Point[]) {
  const real = new Map(actual.map((p) => [p.day, p.value]))
  return old.ahead.flatMap((a) => { const v = real.get(a.day); return v === undefined ? [] : [{ ...a, actual: v }] })
}
export const inside = (c: ReturnType<typeof compared>) => c.filter((p) => p.actual >= p.low80 && p.actual <= p.high80).length
