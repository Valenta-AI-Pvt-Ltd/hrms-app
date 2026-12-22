import { DAY_MS } from "@/lib/dates"
import { deskShowing, isDay, PAGE_SIZES, within } from "@/lib/hr-desk"
import { matches, type Search, type Showing } from "@/lib/it-assets"

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS)

/* The General section: allocation logs and exit interviews. Rules both the server and the screens use. */

/* ---------------- Allocation logs ---------------- */

export const ALLOCATION_STATUS = { full_time: "Allocated – Full time", part_time: "Allocated – Part time", bench: "Unallocated / bench" } as const
export type AllocationStatus = keyof typeof ALLOCATION_STATUS
export const ALLOCATION_STATUSES = Object.keys(ALLOCATION_STATUS) as AllocationStatus[]

/** The usual regions. "Other" in the form adds a new one, which is then offered to everyone. */
export const SERVICE_REGIONS = ["AU", "NZ", "UK", "US", "India"] as const
export const MAX_REGION = 40
// The lines of the company; names people already have on their profile are offered too
export const SERVICE_LINES = ["Staff Augmentation", "Digital Transformation", "Intelligent Automation", "Operations", "Management", "DM and BA"] as const
export const ENDING_SOON_DAYS = 30

/** Reads the names in an import file the way people write them: "Allocated - Full Time", "On Bench", "NA". */
export function statusFrom(text: string): AllocationStatus | null {
  const t = text.toLowerCase().replace(/[^a-z]/g, "")
  if (!t) return null
  if (t.includes("full")) return "full_time"
  if (t.includes("part")) return "part_time"
  if (t.includes("bench") || t.includes("unallocated") || t === "na") return "bench"
  return null
}

/** "4 yrs 8 mos", "3 mos", "12 days": from the start to the end, or to today while it goes on. */
export function durationText(start: string, end: string | null, today: string): string {
  const last = end && end < today ? end : today
  if (last < start) return "Not started"
  const [y1, m1, d1] = start.split("-").map(Number)
  const [y2, m2, d2] = last.split("-").map(Number)
  let months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0)
  if (months < 1) {
    const days = daysBetween(start, last) + 1
    return `${days} day${days === 1 ? "" : "s"}`
  }
  const years = Math.floor(months / 12)
  months -= years * 12
  return [years && `${years} yr${years === 1 ? "" : "s"}`, months && `${months} mo${months === 1 ? "" : "s"}`].filter(Boolean).join(" ")
}

/** Current on a day: started, and not ended before it. */
export const isCurrent = (a: { start: string; end: string | null }, today: string) => a.start <= today && (!a.end || a.end >= today)

export type AllocationFilters = {
  showing: Showing
  q: string
  employee: string
  manager: string
  company: string
  department: string
  location: string // the person's office
  status: AllocationStatus[]
  startFrom: string
  startTo: string
  endFrom: string
  endTo: string
  current: "all" | "current" | "ended"
  region: string[]
  line: string
  place: string // the location of the allocation
  page: number
  size: number
}

const reader = (sp: Search) => {
  const text = (k: string, max = 100) => (typeof sp[k] === "string" ? sp[k].trim().slice(0, max) : "")
  return {
    text,
    day: (k: string) => (isDay(text(k)) ? text(k) : ""),
    list: <T extends string>(k: string, allowed: readonly T[]) => allowed.filter((a) => text(k, 400).split(",").includes(a)),
    any: (k: string, max: number) => [...new Set(text(k, 400).split(",").map((v) => v.trim().slice(0, max)).filter(Boolean))].slice(0, 20),
    page: Math.min(10000, Math.max(1, Math.floor(Number(text("page"))) || 1)),
    size: PAGE_SIZES.find((n) => n === Number(text("size"))) ?? PAGE_SIZES[0],
  }
}

/** Reads the address of the page. Anything that is not allowed becomes the usual choice. */
export function readAllocationFilters(sp: Search, seesAll: boolean): AllocationFilters {
  const r = reader(sp)
  const showing = deskShowing(seesAll)
  const current = r.text("current")
  return {
    showing: showing.find((s) => s === r.text("showing")) ?? showing[0],
    q: r.text("q"),
    employee: r.text("employee"),
    manager: r.text("manager"),
    company: r.text("company"),
    department: r.text("department"),
    location: r.text("location"),
    status: r.list("status", ALLOCATION_STATUSES),
    startFrom: r.day("startFrom"),
    startTo: r.day("startTo"),
    endFrom: r.day("endFrom"),
    endTo: r.day("endTo"),
    current: current === "current" || current === "ended" ? current : "all",
    region: r.any("region", MAX_REGION),
    line: r.text("line"),
    place: r.text("place"),
    page: r.page,
    size: r.size,
  }
}

export const ALLOCATION_PANEL = ["employee", "manager", "company", "department", "location", "status", "startFrom", "startTo", "endFrom", "endTo", "current", "region", "line", "place"] as const

/** From and To of one date are one filter. */
export function allocationFiltersInUse(f: AllocationFilters): number {
  const used = ALLOCATION_PANEL.filter((k) => (Array.isArray(f[k]) ? (f[k] as string[]).length : k === "current" ? f.current !== "all" : !!f[k])).map((k) => k.replace(/(From|To)$/, ""))
  return new Set(used).size
}

export type AllocationLine = { name: string; code: string; email: string; status: AllocationStatus; start: string; end: string | null; region: string; line: string; place: string | null }

export const fitsAllocation = (a: AllocationLine, f: AllocationFilters, today: string) =>
  matches(f.q, a.name, a.code, a.email, a.line, a.region) &&
  (!f.status.length || f.status.includes(a.status)) &&
  within(a.start, f.startFrom, f.startTo) &&
  ((!f.endFrom && !f.endTo) || (!!a.end && within(a.end, f.endFrom, f.endTo))) &&
  (f.current === "all" || isCurrent(a, today) === (f.current === "current")) &&
  (!f.region.length || f.region.includes(a.region)) &&
  (!f.line || a.line === f.line) &&
  (!f.place || a.place === f.place)

/* ---------------- Exit interviews ---------------- */

export const REASONS = {
  better_opportunity: "Better opportunity",
  compensation: "Compensation",
  higher_studies: "Higher studies",
  relocation: "Relocation",
  personal: "Personal / family",
  health: "Health",
  other: "Other",
} as const
export type Reason = keyof typeof REASONS
export const REASON_KEYS = Object.keys(REASONS) as Reason[]
export const REJOIN = { yes: "Yes", no: "No", maybe: "Maybe" } as const
export type Rejoin = keyof typeof REJOIN
export const REJOIN_KEYS = Object.keys(REJOIN) as Rejoin[]
export const MAX_ANSWER = 2000
export const MAX_REASON_OTHER = 200

/** "Relocation", or "Other: Starting my own business" when Other was chosen and explained. */
export const reasonText = (reason: Reason, other: string | null | undefined) => (reason === "other" && other ? `Other: ${other}` : REASONS[reason])

/** An import cell: a reason from the list, "Other: …", or any other words, which become Other with those words. */
export function reasonFromCell(text: string): { reason: Reason; other: string | null } | null {
  const t = text.trim()
  if (!t) return null
  const said = /^other\s*[:\-]\s*(.+)$/i.exec(t)
  if (said) return { reason: "other", other: said[1].trim().slice(0, MAX_REASON_OTHER) }
  const known = reasonFrom(t)
  if (known) return { reason: known, other: null }
  return { reason: "other", other: t.slice(0, MAX_REASON_OTHER) }
}

const letters = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "")

/**
 * "Better opportunity", "better-opportunity" or "Personal" from an import file. Only a whole reason
 * matches (or one part of "Personal / family"), so "Higher salary" is not taken for "Higher studies".
 */
export function reasonFrom(text: string): Reason | null {
  const t = letters(text)
  if (!t) return null
  return REASON_KEYS.find((k) => letters(k) === t || letters(REASONS[k]) === t || REASONS[k].split("/").some((part) => letters(part) === t)) ?? null
}
export function rejoinFrom(text: string): Rejoin | null {
  const t = text.trim().toLowerCase()
  return REJOIN_KEYS.find((k) => k === t) ?? null
}

export const CLEARANCE_STATE = { none: "Not started", open: "In progress", cleared: "Cleared" } as const
export type ClearanceState = keyof typeof CLEARANCE_STATE

export type ExitFilters = {
  showing: Showing
  q: string
  employee: string
  manager: string
  company: string
  department: string
  location: string
  sepFrom: string
  sepTo: string
  reason: Reason[]
  rejoin: "" | Rejoin
  liked: string
  shared: string
  clearance: ClearanceState[]
  by: string
  addedFrom: string
  addedTo: string
  changedBy: string
  changedFrom: string
  changedTo: string
  page: number
  size: number
}

export function readExitFilters(sp: Search, seesAll: boolean): ExitFilters {
  const r = reader(sp)
  const showing = deskShowing(seesAll)
  return {
    showing: showing.find((s) => s === r.text("showing")) ?? showing[0],
    q: r.text("q"),
    employee: r.text("employee"),
    manager: r.text("manager"),
    company: r.text("company"),
    department: r.text("department"),
    location: r.text("location"),
    sepFrom: r.day("sepFrom"),
    sepTo: r.day("sepTo"),
    reason: r.list("reason", REASON_KEYS),
    rejoin: REJOIN_KEYS.find((k) => k === r.text("rejoin")) ?? "",
    liked: r.text("liked"),
    shared: r.text("shared"),
    clearance: r.list("clearance", Object.keys(CLEARANCE_STATE) as ClearanceState[]),
    by: r.text("by"),
    addedFrom: r.day("addedFrom"),
    addedTo: r.day("addedTo"),
    changedBy: r.text("changedBy"),
    changedFrom: r.day("changedFrom"),
    changedTo: r.day("changedTo"),
    page: r.page,
    size: r.size,
  }
}

export const EXIT_PANEL = ["employee", "manager", "company", "department", "location", "sepFrom", "sepTo", "reason", "rejoin", "liked", "shared", "clearance", "by", "addedFrom", "addedTo", "changedBy", "changedFrom", "changedTo"] as const

export function exitFiltersInUse(f: ExitFilters): number {
  const used = EXIT_PANEL.filter((k) => (Array.isArray(f[k]) ? (f[k] as string[]).length : !!f[k])).map((k) => k.replace(/(From|To)$/, ""))
  return new Set(used).size
}

export type ExitLine = {
  name: string; code: string; email: string; separation: string; reason: Reason; reasonOther: string; rejoin: Rejoin | null; liked: string; shared: string
  clearance: ClearanceState; by: { name: string; code: string | null }; addedDay: string; changedBy: { name: string; code: string | null } | null; changedDay: string | null
}

export const fitsExit = (e: ExitLine, f: ExitFilters) =>
  matches(f.q, e.name, e.code, e.email, e.reasonOther) &&
  within(e.separation, f.sepFrom, f.sepTo) &&
  (!f.reason.length || f.reason.includes(e.reason)) &&
  (!f.rejoin || e.rejoin === f.rejoin) &&
  (!f.liked || e.liked.toLowerCase().includes(f.liked.toLowerCase())) &&
  (!f.shared || e.shared.toLowerCase().includes(f.shared.toLowerCase())) &&
  (!f.clearance.length || f.clearance.includes(e.clearance)) &&
  (!f.by || matches(f.by, e.by.name, e.by.code)) &&
  within(e.addedDay, f.addedFrom, f.addedTo) &&
  (!f.changedBy || (!!e.changedBy && matches(f.changedBy, e.changedBy.name, e.changedBy.code))) &&
  ((!f.changedFrom && !f.changedTo) || (!!e.changedDay && within(e.changedDay, f.changedFrom, f.changedTo)))

/** The share of answers that are Yes, as a whole percent; null without answers. */
export function rejoinShare(answers: (Rejoin | null)[]): number | null {
  const given = answers.filter((a) => a !== null)
  return given.length ? Math.round((given.filter((a) => a === "yes").length / given.length) * 100) : null
}

/** "15-Jan-2027", "2027-01-15", "15/01/2027" or "15 Jan 2027" from an import file, as "2027-01-15". */
export function dayFrom(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  if (isDay(t)) return t
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
  let m = /^(\d{1,2})[-\s/]([A-Za-z]{3})[A-Za-z]*[-\s/](\d{4})$/.exec(t)
  if (m) {
    const mo = MONTHS.indexOf(m[2].toLowerCase())
    if (mo < 0) return null
    const d = `${m[3]}-${String(mo + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`
    return isDay(d) ? d : null
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)
  if (m) {
    const d = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`
    return isDay(d) ? d : null
  }
  return null
}
