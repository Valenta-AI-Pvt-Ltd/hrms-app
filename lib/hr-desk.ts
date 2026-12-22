// The rules of the HR desk: what a request has, who may see it, and the filters. No database access here.
import { orgToday, isoDay, zonedParts } from "@/lib/dates"
import { matches, SHOWING, type Search, type Showing } from "@/lib/it-assets"

export const CATEGORIES = ["General query", "Leave", "Payroll", "Others"] as const
export const PRIORITIES = ["High", "Medium", "Low"] as const
export const NOT_SET = "Not set"
export const STATUS = { OPEN: "Open", IN_PROGRESS: "In progress", COMPLETED: "Completed" } as const
export type RequestStatus = keyof typeof STATUS
export const STATUSES = Object.keys(STATUS) as RequestStatus[]
export const RATINGS = { none: "Not rated", low: "1–2 ★", middle: "3 ★", high: "4–5 ★" } as const
export const ratingGroup = (r: number | null): keyof typeof RATINGS => (r === null ? "none" : r <= 2 ? "low" : r === 3 ? "middle" : "high")

export const MAX_TEXT = 2000
export const MAX_SOLUTION = 500
export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const FILE_TOO_LARGE = "The file is larger than 5 MB"

/** HR sees every request. Others see their own and those of their people, but not the private ones of their people. */
export const maySeeRequest = (who: { isHr: boolean; isSelf: boolean; isAbove: boolean }, isPrivate: boolean) =>
  who.isHr || who.isSelf || (who.isAbove && !isPrivate)

/* ---------------- Filters ---------------- */

/** Only HR can choose "All data", and starts with it: HR answers everybody. */
export const deskShowing = (isHr: boolean) => (Object.keys(SHOWING) as Showing[]).filter((s) => s !== "all" || isHr)

export const PAGE_SIZES = [25, 50, 100] as const
const WITH = ["any", "yes", "no"] as const
export type With = (typeof WITH)[number]

export type RequestFilters = {
  showing: Showing
  q: string
  // on the person
  employee: string
  manager: string // an employee id
  company: string
  department: string
  location: string
  // on the columns
  code: string
  raisedFrom: string // "2026-12-17" or empty, like the other days
  raisedTo: string
  addedFrom: string
  addedTo: string
  description: string
  category: string[]
  priority: string[]
  file: With
  status: RequestStatus[]
  by: string // user id of who answered
  resolution: string
  rating: string[]
  solution: With
  // of the list
  page: number
  size: number
}

export const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v)

/** Reads the address of the page. Anything that is not allowed becomes the usual choice. */
export function readRequestFilters(sp: Search, isHr: boolean): RequestFilters {
  const text = (k: string) => (typeof sp[k] === "string" ? sp[k].trim().slice(0, 100) : "")
  const day = (k: string) => (isDay(text(k)) ? text(k) : "")
  const some = <T extends string>(k: string, allowed: readonly T[]) => allowed.filter((a) => text(k).split(",").includes(a))
  const has = (k: string) => WITH.find((w) => w === text(k)) ?? "any"
  const showing = deskShowing(isHr)
  return {
    showing: showing.find((s) => s === text("showing")) ?? showing[0],
    q: text("q"),
    employee: text("employee"),
    manager: text("manager"),
    company: text("company"),
    department: text("department"),
    location: text("location"),
    code: text("code"),
    raisedFrom: day("raisedFrom"),
    raisedTo: day("raisedTo"),
    addedFrom: day("addedFrom"),
    addedTo: day("addedTo"),
    description: text("description"),
    category: some("category", CATEGORIES),
    priority: some("priority", [...PRIORITIES, NOT_SET]),
    file: has("file"),
    status: some("status", STATUSES),
    by: text("by"),
    resolution: text("resolution"),
    rating: some("rating", Object.keys(RATINGS)),
    solution: has("solution"),
    page: Math.min(10000, Math.max(1, Math.floor(Number(text("page"))) || 1)),
    size: PAGE_SIZES.find((n) => n === Number(text("size"))) ?? PAGE_SIZES[0],
  }
}

/** The filters of the panel. Status is counted with them, although it also has its own buttons. */
export const PANEL = [
  "employee", "manager", "company", "department", "location", "code", "raisedFrom", "raisedTo", "addedFrom", "addedTo", "description",
  "category", "priority", "file", "status", "by", "resolution", "rating", "solution",
] as const
/** From and To of one date are one filter. */
export const filtersInUse = (f: RequestFilters) =>
  new Set(PANEL.filter((k) => (Array.isArray(f[k]) ? f[k].length > 0 : f[k] && f[k] !== "any")).map((k) => k.replace(/(From|To)$/, ""))).size

export type Filterable = {
  person: { name: string; code: string; email: string }
  raisedDay: string
  addedDay: string
  description: string
  category: string
  priority: string | null
  file: string | null
  status: RequestStatus
  respondedById: string | null
  respondedBy: string | null
  resolution: string | null
  rating: number | null
  proposedSolution: string | null
}
export const within = (day: string, from: string, to: string) => (!from || day >= from) && (!to || day <= to)
const fits = (w: With, there: boolean) => w === "any" || there === (w === "yes")
const oneOf = (list: string[], v: string) => !list.length || list.includes(v)

/** Every filter on a request except the status, which the buttons above the list count. */
export const fitsFilters = (r: Filterable, f: RequestFilters) =>
  matches(f.q, r.person.name, r.person.code, r.person.email, r.description, r.category, r.priority ?? NOT_SET, r.file, r.respondedBy, r.resolution, r.proposedSolution) &&
  (!f.code || r.person.code.toLowerCase().includes(f.code.replace(/^#/, "").toLowerCase())) &&
  within(r.raisedDay, f.raisedFrom, f.raisedTo) &&
  within(r.addedDay, f.addedFrom, f.addedTo) &&
  (!f.description || matches(f.description, r.description)) &&
  oneOf(f.category, r.category) &&
  oneOf(f.priority, r.priority ?? NOT_SET) &&
  fits(f.file, !!r.file) &&
  (!f.by || r.respondedById === f.by) &&
  (!f.resolution || matches(f.resolution, r.resolution)) &&
  oneOf(f.rating, ratingGroup(r.rating)) &&
  fits(f.solution, !!r.proposedSolution)

/* ---------------- Dates ---------------- */

/** The day of a moment in a time zone, "2026-12-17". */
export const dayIn = (timeZone: string, moment: Date) => isoDay(orgToday(timeZone, moment))

/** "2026-12-17T13:42" for a moment, as a date and time field wants it. */
export function wallTime(timeZone: string, moment: Date): string {
  const { hour, minute } = zonedParts(timeZone, moment)
  return `${dayIn(timeZone, moment)}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
}

/** The moment at which the clock in a time zone shows "2026-12-17T13:42". Null when it is not a date and time. */
export function momentOf(wall: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall) || !isDay(wall.slice(0, 10))) return null
  const asked = Date.parse(`${wall}:00Z`)
  if (Number.isNaN(asked)) return null
  let t = asked
  // Twice, because the first guess can be on the other side of a clock change
  for (let i = 0; i < 2; i++) t += asked - Date.parse(`${wallTime(timeZone, new Date(t))}:00Z`)
  return new Date(t)
}
