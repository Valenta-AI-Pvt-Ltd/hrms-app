/*
 * What an analytics page shows, as data. The same description draws the page, its tables and the CSV file,
 * so the three can never disagree. Made on the server; holds only what the viewer may see.
 */

export type Unit = "people" | "percent" | "days" | "hours" | "years" | "requests" | "checkins" | "goals"
/** The lists of people that can be opened behind a figure or a mark. */
export type Behind = "headcount" | "joined" | "left" | "notice" | "present" | "notIn" | "onLeave" | "late" | "early" | "absent" | "waiting"

export type Figure = {
  id: string // "WF-02", see docs/hrms-analytics-context
  label: string
  value: number | null // null: not shown, "why" says why
  unit: Unit
  previous?: number | null // of the period before; empty: no comparison
  better?: "up" | "down" // which way is good; empty: neither
  note?: string
  why?: string
  warn?: boolean
  behind?: Behind
}

export type Row = { label: string; ref?: string } & Record<string, number | string | null | undefined> // ref: the month, day or id behind the mark
export type Chart = {
  id: string
  title: string
  sub: string
  kind: "line" | "area" | "bars" | "stacked" | "rows" | "stackedRows" | "donut" | "heat" | "stages"
  unit: Unit
  series: { key: string; name: string }[] // heat: the columns are series, the rows are weekdays
  rows: Row[]
  /** What a click on a mark does: opens the people behind it, or filters the page by it. */
  behind?: Behind
  filter?: "department" | "location"
  note?: string
  hidden?: string // why the chart is not shown
  scale?: [number, number] // of the value axis, when it does not start at 0
}

export type Tone = "good" | "warn" | "bad" | "info" | "none"
/** sub: one line under the title. action: a page of the app, after the company part of the address. tone: the last cell of the row is a badge in this colour. */
export type Table = { title: string; sub?: string; action?: { label: string; href: string }; head: string[]; rows: { label: string; ref?: string; tone?: Tone; cells: (string | number | null)[] }[] }
/** more: tables after the main one, such as the lists a manager acts on. */
export type View = { figures: Figure[]; charts: Chart[]; table?: Table; more?: Table[]; notes: string[] }

export const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null)
export const round = (n: number | null, digits = 1) => (n === null ? null : Math.round(n * 10 ** digits) / 10 ** digits)

const WORDS: Record<Unit, [string, string]> = { people: ["person", "people"], percent: ["%", "%"], days: ["day", "days"], hours: ["hour", "hours"], years: ["year", "years"], requests: ["request", "requests"], checkins: ["check-in", "check-ins"], goals: ["goal", "goals"] }
/** "214", "91.3%", "8.2 h". */
export function show(n: number | null | undefined, unit: Unit): string {
  if (n === null || n === undefined) return "–"
  const text = n.toLocaleString("en-IN", { maximumFractionDigits: 1 })
  return unit === "percent" ? `${text}%` : unit === "hours" ? `${text} h` : text
}
export const withUnit = (n: number | null | undefined, unit: Unit) => (unit === "percent" || unit === "hours" || n === null || n === undefined ? show(n, unit) : `${show(n, unit)} ${WORDS[unit][n === 1 ? 0 : 1]}`)

/** The change from the period before: "4 more", "2 pts lower", or null when there is nothing to compare with. Short, so it fits a card on one line. */
export function change(f: Figure): { text: string; tone: "good" | "bad" | "none" } | null {
  if (f.value === null || f.previous === null || f.previous === undefined) return null
  const d = round(f.value - f.previous)!
  if (d === 0) return { text: "Same as before", tone: "none" }
  const amount = f.unit === "percent" ? `${Math.abs(d)} ${Math.abs(d) === 1 ? "pt" : "pts"} ${d > 0 ? "higher" : "lower"}` : `${show(Math.abs(d), f.unit)} ${d > 0 ? "more" : "fewer"}`
  return { text: `${amount} than before`, tone: f.better ? ((d > 0) === (f.better === "up") ? "good" : "bad") : "none" }
}

/** Every chart, figure and table of a page as rows for one CSV file. */
export const CSV_HEAD = ["Part", "Group", "What", "Value", "Unit"]
export function csvRows(v: View): (string | number)[][] {
  const out: (string | number)[][] = v.figures.map((f) => ["Figures", f.label, "Value", f.value ?? f.why ?? "", f.unit])
  for (const c of v.charts) {
    if (c.hidden) out.push([c.title, "", "Not shown", c.hidden, ""])
    else for (const r of c.rows) for (const s of c.series) out.push([c.title, r.label, s.name, (r[s.key] as number | null) ?? "", c.unit])
  }
  for (const t of [...(v.table ? [v.table] : []), ...(v.more ?? [])]) for (const r of t.rows) r.cells.forEach((c, i) => out.push([t.title, r.label, t.head[i + 1], c ?? "", ""]))
  return out
}
