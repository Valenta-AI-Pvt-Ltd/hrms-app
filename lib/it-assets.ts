// The rules of the IT & Assets pages: who is in view, the filters, and how a row is judged.
// No database access here.
import { DAY_MS } from "@/lib/dates"

export const ASSET_PAGES = {
  agreements: { path: "", label: "Asset agreements", about: "Laptop and equipment agreements signed by each employee" },
  takeHome: { path: "/take-home", label: "Take-home passes", about: "Assets taken out of the office, and why" },
  security: { path: "/security-hygiene", label: "Security hygiene", about: "Device and account checks from each security review" },
} as const
export type AssetPage = keyof typeof ASSET_PAGES

/* ---------------- Who is in view ---------------- */

export const SHOWING = {
  all: "All data",
  team_me: "Reportees + my data",
  team: "Reportees' data",
  direct: "Direct reportees' data",
  me: "My data",
} as const
export type Showing = keyof typeof SHOWING

/** Take-home passes are open to everyone. The other two never offer "All data", also not to HR. */
export const showingOptions = (page: AssetPage) => (Object.keys(SHOWING) as Showing[]).filter((s) => s !== "all" || page === "takeHome")

type Link = { id: string; managerId: string | null }

/** Everyone who reports to this person, directly or through others. Never the person. */
export function everyoneUnder(people: Link[], boss: string): Set<string> {
  const reports = new Map<string, string[]>()
  for (const p of people) if (p.managerId) reports.set(p.managerId, [...(reports.get(p.managerId) ?? []), p.id])
  const found = new Set<string>()
  const next = [boss]
  while (next.length)
    for (const id of reports.get(next.pop()!) ?? [])
      // A circle in the reporting line must not run forever
      if (id !== boss && !found.has(id)) {
        found.add(id)
        next.push(id)
      }
  return found
}

/** Who a choice of "Showing" contains. Null: everyone. */
export function inView(showing: Showing, me: string | null, people: Link[]): Set<string> | null {
  if (showing === "all") return null
  if (!me) return new Set()
  if (showing === "me") return new Set([me])
  if (showing === "direct") return new Set(people.filter((p) => p.managerId === me && p.id !== me).map((p) => p.id))
  const under = everyoneUnder(people, me)
  return showing === "team_me" ? under.add(me) : under
}

/* ---------------- Filters ---------------- */

export const EMPLOYEE_STATUS = { active: "Active employees", exited: "Exited employees", all: "All employees" } as const
export type Filters = {
  showing: Showing
  q: string
  employee: string
  manager: string // an employee id
  status: keyof typeof EMPLOYEE_STATUS
  company: string
  department: string
  location: string
  from: string // "2026-12-16" or empty
  to: string
  show: number // rows
}
export type Search = Record<string, string | string[] | undefined>
export const ROWS = 100

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v)

/** Reads the address of the page. Anything that is not allowed becomes the usual choice. */
export function readFilters(page: AssetPage, sp: Search): Filters {
  const text = (k: string) => (typeof sp[k] === "string" ? sp[k].trim().slice(0, 100) : "")
  const day = (k: string) => (isDay(text(k)) ? text(k) : "")
  const showing = showingOptions(page)
  return {
    showing: showing.find((s) => s === text("showing")) ?? showing[0],
    q: text("q"),
    employee: text("employee"),
    manager: text("manager"),
    status: Object.hasOwn(EMPLOYEE_STATUS, text("status")) ? (text("status") as Filters["status"]) : "active",
    company: text("company"),
    department: text("department"),
    location: text("location"),
    from: day("from"),
    to: day("to"),
    show: Math.min(5000, Math.max(ROWS, Math.ceil(Number(text("show")) / ROWS) * ROWS || ROWS)),
  }
}

export const PANEL_FILTERS = ["employee", "manager", "status", "company", "department", "location", "from", "to"] as const
export const filtersInUse = (f: Filters) => PANEL_FILTERS.filter((k) => f[k] && !(k === "status" && f[k] === "active")).length

/** Every word of the search must be somewhere in the row. */
export function matches(search: string, ...texts: (string | null | undefined)[]): boolean {
  const all = texts.filter(Boolean).join(" ").toLowerCase()
  return search.toLowerCase().split(/\s+/).every((w) => all.includes(w.replace(/^#/, "")))
}

/** A row without a date is left out as soon as a date is chosen. */
export const inRange = (day: string | null | undefined, f: { from: string; to: string }) =>
  (!f.from && !f.to) || (!!day && (!f.from || day >= f.from) && (!f.to || day <= f.to))

/* ---------------- Agreements ---------------- */

export const ENDING_DAYS = 90
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS)

export type AgreementState = "Active" | "Ended" | "Returned" | "Lost" | "Damaged"
export function agreementState(status: string | null | undefined, end: string | null, today: string): AgreementState {
  if (status === "Returned" || status === "Lost" || status === "Damaged") return status
  return end && end < today ? "Ended" : "Active"
}

export const endsSoon = (end: string | null, today: string) => !!end && end >= today && daysBetween(today, end) <= ENDING_DAYS

/** "1 yr 3 mo left", "12 days left", "Ends today" or "Ended". */
export function timeLeft(end: string, today: string): string {
  const days = daysBetween(today, end)
  if (days < 0) return "Ended"
  if (days === 0) return "Ends today"
  const [a, b] = [new Date(today), new Date(end)]
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth()
  if (b.getUTCDate() < a.getUTCDate()) months--
  if (months < 1) return `${days} ${days === 1 ? "day" : "days"} left`
  const [y, m] = [Math.floor(months / 12), months % 12]
  return `${[y && `${y} yr`, m && `${m} mo`].filter(Boolean).join(" ")} left`
}

/** How much of the agreement has passed, 0 to 100. */
export function termPassed(start: string, end: string, today: string): number {
  const whole = daysBetween(start, end)
  if (whole <= 0) return today >= end ? 100 : 0
  return Math.round(Math.min(1, Math.max(0, daysBetween(start, today) / whole)) * 100)
}

/* ---------------- Take-home passes ---------------- */

/** The devices in the Asset list of the forms. "Other" asks for the name. */
export const ASSET_NAMES = ["Laptop", "Headphones", "Headset", "Mouse", "Keyboard", "Monitor", "UPS", "Other"] as const

export type AssetKind = Exclude<(typeof ASSET_NAMES)[number], "Other"> | "Other"
const KINDS: [AssetKind, RegExp][] = [
  ["Headset", /head ?set/i],
  ["Headphones", /head ?phone|ear ?(phone|bud)/i],
  ["Laptop", /laptop|macbook|notebook/i],
  ["Mouse", /\bmouse|\bmice\b/i],
  ["Keyboard", /key ?board/i],
  ["Monitor", /monitor|screen|display/i],
  ["UPS", /\bups\b|power backup/i],
]
export function assetKind(name: string): AssetKind {
  return KINDS.find(([, re]) => re.test(name))?.[0] ?? "Other"
}

/* ---------------- Security reviews ---------------- */

export const INACTIVE_DAYS = 30
export const longInactive = (days: number | null) => days !== null && days > INACTIVE_DAYS
export const issueLevel = (n: number): "low" | "medium" | "high" => (n >= 8 ? "high" : n >= 6 ? "medium" : "low")
export const MAX_REVIEW_ROWS = 100
