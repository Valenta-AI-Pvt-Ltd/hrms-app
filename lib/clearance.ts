// The rules of the exit clearance: the five sign-offs, who gives them, and the filters. No database access here.
import { DAY_MS } from "@/lib/dates"
import { deskShowing, isDay, PAGE_SIZES, within } from "@/lib/hr-desk"
import { matches, type Search, type Showing } from "@/lib/it-assets"

/** In the order of the sign-offs. The keys are saved in the database, so a label can change but a key cannot. */
export const STEPS = [
  { key: "manager", team: "Manager", title: "Manager handover", about: "Work, files and client contacts handed over", signer: "Reporting manager", items: ["Work handed over", "Files handed over", "Client contacts handed over"] },
  { key: "it", team: "IT", title: "IT assets returned", about: "Laptop, headset, access card; accounts disabled", signer: "IT", items: ["Laptop", "Headset", "Access card", "Accounts disabled"] },
  { key: "admin", team: "Admin", title: "Admin & access", about: "Desk, locker and ID card returned", signer: "Admin", items: ["Desk", "Locker", "ID card"] },
  { key: "finance", team: "Finance", title: "Finance dues", about: "Advances, reimbursements and final settlement", signer: "Finance", items: ["Advances", "Reimbursements", "Final settlement"] },
  { key: "hr", team: "HR", title: "HR exit", about: "Exit interview, relieving and experience letters", signer: "HR", items: ["Exit interview", "Relieving letter", "Experience letter"] },
] as const
export type StepKey = (typeof STEPS)[number]["key"]
export const STEP_KEYS = STEPS.map((s) => s.key)
export const stepOf = (key: StepKey) => STEPS.find((s) => s.key === key)!

/** The teams whose people HR chooses. The manager comes from the reporting line, and every HR user can sign for HR. */
export const CHOSEN = ["it", "admin", "finance"] as const
export type ChosenStep = (typeof CHOSEN)[number]
export const MAX_SIGNERS = 5

type Who = { isHr: boolean; isSelf: boolean; isManager: boolean; signs: readonly StepKey[] }
/** Nobody clears themselves. HR can act for everyone else, for example when a signer is away. */
export const mayWork = (step: StepKey, who: Who) => !who.isSelf && (who.isHr || (step === "manager" && who.isManager) || (step !== "hr" && who.signs.includes(step)))

/** The sign-off that comes next. Null: all are there. */
export const nextStep = (signed: readonly StepKey[]): StepKey | null => STEP_KEYS.find((k) => !signed.includes(k)) ?? null

/* ---------------- Items ---------------- */

export const ITEM_STATUS = { PENDING: "Pending", DONE: "Done", NA: "Not applicable" } as const
export type ItemStatus = keyof typeof ITEM_STATUS
export const ITEM_STATUSES = Object.keys(ITEM_STATUS) as ItemStatus[]
/** extra: added by the signer. The others belong to the form and stay on it. */
export type Item = { name: string; status: ItemStatus; date: string; remarks: string; extra: boolean }
export const MAX_ITEMS = 20
export const MAX_REMARKS = 300
export const newItems = (step: StepKey): Item[] => stepOf(step).items.map((name) => ({ name, status: "PENDING", date: "", remarks: "", extra: false }))

/** What is saved of the form, or a message when something is wrong with it. */
export function checkItems(saved: Item[], sent: Item[], today: string): Item[] | string {
  const own = saved.filter((i) => !i.extra)
  if (own.some((i, n) => sent[n]?.name !== i.name)) return "This form was just changed. Reload the page."
  const names = new Set<string>()
  const items: Item[] = []
  for (const [n, i] of sent.entries()) {
    if (!i.name) return "Write the name of the item you added, or remove it"
    if (names.has(i.name.toLowerCase())) return `"${i.name}" is on the list twice`
    names.add(i.name.toLowerCase())
    // Only a finished item has a date
    const date = i.status === "DONE" ? i.date || today : ""
    if (date && !isDay(date)) return `Enter the date of "${i.name}"`
    if (date > today) return `The date of "${i.name}" cannot be in the future`
    items.push({ name: i.name, status: i.status, date, remarks: i.remarks, extra: n >= own.length })
  }
  return items
}
export const openItems = (items: Pick<Item, "status">[]) => items.filter((i) => i.status === "PENDING").length

/* ---------------- Dates ---------------- */

export const isOverdue = (c: { relieving: string; cleared: boolean }, today: string) => !c.cleared && c.relieving < today

/** "Today", "In 12 days" or "3 days ago". */
export function fromToday(day: string, today: string): string {
  const n = Math.round((Date.parse(day) - Date.parse(today)) / DAY_MS)
  if (n === 0) return "Today"
  const days = `${Math.abs(n)} ${Math.abs(n) === 1 ? "day" : "days"}`
  return n > 0 ? `In ${days}` : `${days} ago`
}

/* ---------------- Filters ---------------- */

export const PROGRESS = { not_started: "Not started", in_progress: "In progress", cleared: "Cleared" } as const
export type Progress = keyof typeof PROGRESS
export const progressOf = (signed: number): Progress => (signed === 0 ? "not_started" : signed >= STEPS.length ? "cleared" : "in_progress")

export type ClearanceFilters = {
  showing: Showing
  q: string
  employee: string
  manager: string // an employee id: everybody under this person
  company: string
  department: string
  location: string
  designation: string
  relievingFrom: string // "2026-12-31" or empty
  relievingTo: string
  reportingTo: string // an employee id: only the direct reports
  progress: Progress[]
  pending: StepKey[]
  page: number
  size: number
}

/** Reads the address of the page. seesAll: HR and the people who sign for IT, Admin or Finance. */
export function readClearanceFilters(sp: Search, seesAll: boolean): ClearanceFilters {
  const text = (k: string) => (typeof sp[k] === "string" ? sp[k].trim().slice(0, 100) : "")
  const day = (k: string) => (isDay(text(k)) ? text(k) : "")
  const some = <T extends string>(k: string, allowed: readonly T[]) => allowed.filter((a) => text(k).split(",").includes(a))
  const showing = deskShowing(seesAll)
  return {
    showing: showing.find((s) => s === text("showing")) ?? showing[0],
    q: text("q"),
    employee: text("employee"),
    manager: text("manager"),
    company: text("company"),
    department: text("department"),
    location: text("location"),
    designation: text("designation"),
    relievingFrom: day("relievingFrom"),
    relievingTo: day("relievingTo"),
    reportingTo: text("reportingTo"),
    progress: some("progress", Object.keys(PROGRESS) as Progress[]),
    pending: some("pending", STEP_KEYS),
    page: Math.min(10000, Math.max(1, Math.floor(Number(text("page"))) || 1)),
    size: PAGE_SIZES.find((n) => n === Number(text("size"))) ?? PAGE_SIZES[0],
  }
}

export const CLEARANCE_PANEL = ["employee", "manager", "company", "department", "location", "designation", "relievingFrom", "relievingTo", "reportingTo", "progress", "pending"] as const
/** From and To of one date are one filter. */
export const clearanceFiltersInUse = (f: ClearanceFilters) => new Set(CLEARANCE_PANEL.filter((k) => f[k].length > 0).map((k) => k.replace(/(From|To)$/, ""))).size

export type Leaver = { person: { name: string; code: string; email: string }; designation: string | null; manager: { id: string } | null; relieving: string; signed: StepKey[] }
export function fitsClearance(c: Leaver, f: ClearanceFilters): boolean {
  const next = nextStep(c.signed)
  return (
    matches(f.q, c.person.name, c.person.code, c.person.email) &&
    (!f.designation || c.designation === f.designation) &&
    within(c.relieving, f.relievingFrom, f.relievingTo) &&
    (!f.reportingTo || c.manager?.id === f.reportingTo) &&
    (!f.progress.length || f.progress.includes(progressOf(c.signed.length))) &&
    (!f.pending.length || (next !== null && f.pending.includes(next)))
  )
}

/** Who still has to be cleared first, the next to leave on top; then the cleared ones, the latest on top. */
export const inOrder = (a: { relieving: string; cleared: boolean }, b: { relieving: string; cleared: boolean }) =>
  Number(a.cleared) - Number(b.cleared) || (a.cleared ? -1 : 1) * a.relieving.localeCompare(b.relieving)
