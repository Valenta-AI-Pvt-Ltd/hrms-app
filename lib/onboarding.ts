// The rules of the onboarding checklist: the items, who may tick them, and the filters. No database access here.
import { deskShowing, isDay, PAGE_SIZES, within } from "@/lib/hr-desk"
import { matches, type Search, type Showing } from "@/lib/it-assets"

/** The keys are saved in the database, so a label can change but a key cannot. */
export const GROUPS = [
  {
    label: "Paperwork",
    items: [
      { key: "profile", label: "Profile updated in HRMS" },
      { key: "documents", label: "Document hard copies submitted" },
      { key: "appointment_letter", label: "Appointment letter received" },
      { key: "photo_form", label: "Professional photo form filled" },
      { key: "id_card", label: "ID card form filled" },
    ],
  },
  {
    label: "IT & Access",
    items: [
      { key: "laptop", label: "Laptop issued & IT set-up completed" },
      { key: "access_card", label: "Access card received" },
    ],
  },
  {
    label: "Welcome",
    items: [
      { key: "induction", label: "Induction scheduled" },
      { key: "manager_call", label: "Introductory call with manager done" },
      { key: "buddy", label: "Buddy assigned" },
      { key: "first_week_goals", label: "First-week goals discussed with manager" },
    ],
  },
  {
    label: "Training & Policies",
    items: [
      { key: "hipaa", label: "HIPAA training completed" },
      { key: "security", label: "Security training completed" },
      { key: "policies", label: "Company policies acknowledged" },
    ],
  },
] as const
export type ItemKey = (typeof GROUPS)[number]["items"][number]["key"]
export const ITEMS: readonly { key: ItemKey; label: string }[] = GROUPS.flatMap((g) => [...g.items])
export const KEYS = ITEMS.map((i) => i.key)
export const MAX_NOTE = 1000 // characters in the comment
const MANAGER_ITEMS: ItemKey[] = ["manager_call", "first_week_goals"]

/** The items this person may change: HR and the new joiner every item, the managers above their own two. */
export function mayTick(who: { isHr: boolean; isSelf: boolean; isAbove: boolean }): ItemKey[] {
  if (who.isHr || who.isSelf) return KEYS
  return who.isAbove ? MANAGER_ITEMS : []
}

/** What is saved, without anything that is no longer on the list. */
export const doneItems = (saved: string[]) => KEYS.filter((k) => saved.includes(k))

/** Never 100 while something is open. */
export const percent = (done: number, total: number) => (done >= total ? (total ? 100 : 0) : Math.min(99, Math.round((done / total) * 100)))

/* ---------------- Filters ---------------- */

export const PROGRESS = { complete: "Complete", pending: "Pending" } as const
export type Progress = keyof typeof PROGRESS
export const progressOf = (done: ItemKey[]): Progress => (done.length === KEYS.length ? "complete" : "pending")

export type OnboardingFilters = {
  showing: Showing
  q: string
  employee: string
  manager: string // an employee id
  company: string
  department: string
  location: string
  addedFrom: string // "2026-12-17" or empty
  addedTo: string
  by: string // name or employee ID of who changed it last
  changedFrom: string
  changedTo: string
  yes: ItemKey[]
  no: ItemKey[]
  progress: Progress | ""
  page: number
  size: number
}

/** Reads the address of the page. Anything that is not allowed becomes the usual choice. */
export function readOnboardingFilters(sp: Search, isHr: boolean): OnboardingFilters {
  const text = (k: string, max = 100) => (typeof sp[k] === "string" ? sp[k].trim().slice(0, max) : "")
  const day = (k: string) => (isDay(text(k)) ? text(k) : "")
  const items = (k: string) => KEYS.filter((key) => text(k, 400).split(",").includes(key))
  const showing = deskShowing(isHr)
  const yes = items("yes")
  return {
    showing: showing.find((s) => s === text("showing")) ?? showing[0],
    q: text("q"),
    employee: text("employee"),
    manager: text("manager"),
    company: text("company"),
    department: text("department"),
    location: text("location"),
    addedFrom: day("addedFrom"),
    addedTo: day("addedTo"),
    by: text("by"),
    changedFrom: day("changedFrom"),
    changedTo: day("changedTo"),
    yes,
    no: items("no").filter((k) => !yes.includes(k)),
    progress: text("progress") === "complete" ? "complete" : text("progress") === "pending" ? "pending" : "",
    page: Math.min(10000, Math.max(1, Math.floor(Number(text("page"))) || 1)),
    size: PAGE_SIZES.find((n) => n === Number(text("size"))) ?? PAGE_SIZES[0],
  }
}

export const ONBOARDING_PANEL = ["employee", "manager", "company", "department", "location", "addedFrom", "addedTo", "by", "changedFrom", "changedTo", "yes", "no"] as const

/** From and To of one date are one filter; every checklist item counts for itself. */
export function onboardingFiltersInUse(f: OnboardingFilters): number {
  const single = ONBOARDING_PANEL.filter((k) => k !== "yes" && k !== "no" && f[k]).map((k) => k.replace(/(From|To)$/, ""))
  return new Set(single).size + f.yes.length + f.no.length
}

export type Joiner = { person: { name: string; code: string; email: string }; addedDay: string; changedDay: string | null; changedBy: { name: string; code: string | null } | null; done: ItemKey[] }

/** Every filter except the progress, which the buttons above the list count. */
export const fitsOnboarding = (r: Joiner, f: OnboardingFilters) =>
  matches(f.q, r.person.name, r.person.code, r.person.email) &&
  within(r.addedDay, f.addedFrom, f.addedTo) &&
  (!f.by || (!!r.changedBy && matches(f.by, r.changedBy.name, r.changedBy.code))) &&
  ((!f.changedFrom && !f.changedTo) || (!!r.changedDay && within(r.changedDay, f.changedFrom, f.changedTo))) &&
  f.yes.every((k) => r.done.includes(k)) &&
  !f.no.some((k) => r.done.includes(k))
