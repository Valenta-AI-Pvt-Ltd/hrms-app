// Travel and reimbursement rules: validation, trip length, totals and CSV. Pure, no database access,
// so the form and the server agree and it can be tested on its own.

import { isDay, PAGE_SIZES } from "@/lib/hr-desk"
import type { Search } from "@/lib/it-assets"

export const TRAVEL_STATUSES = ["DRAFT", "PENDING", "APPROVED", "REJECTED", "CANCELLED", "PAID"] as const
export type TravelStatus = (typeof TRAVEL_STATUSES)[number]

export const STATUS_LABEL: Record<TravelStatus, string> = {
  DRAFT: "Draft", PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled", PAID: "Paid",
}

/**
 * The label shown to people, which depends on the tab. A request waits on the manager and is then
 * approved; an expense claim waits on the manager, then on Finance to pay it.
 */
export function statusLabel(status: TravelStatus, tab: "requests" | "expenses"): string {
  if (status === "PENDING") return "Waiting for manager"
  if (status === "APPROVED") return tab === "expenses" ? "Waiting for Finance" : "Approved"
  return STATUS_LABEL[status]
}

/** Only an approved expense claim can be marked as paid, and only by Finance. */
export const canPay = (status: TravelStatus) => status === "APPROVED"

/** An amount with the workspace currency, e.g. "₹1,234.50". Falls back to the code if it is unknown. */
export function money(amount: number, currency = "INR"): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${currency} ${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
}

/** Claims must be sent within this many days of the trip ending. */
export const CLAIM_WINDOW_DAYS = 30

/** Whether a claim for a trip ending on `tripEndIso` may still be sent on `todayIso`. */
export function claimWithinWindow(tripEndIso: string, todayIso: string): boolean {
  const end = asDate(tripEndIso)
  const today = asDate(todayIso)
  if (!end || !today) return true // a bad date is caught by validateExpense, not here
  const days = Math.floor((today.getTime() - end.getTime()) / 86_400_000)
  return days <= CLAIM_WINDOW_DAYS
}

// The per diem bands shown on the request form. "None" means no per diem is claimed.
export const PER_DIEM_BANDS = ["None", "Domestic – Standard", "Domestic – Metro", "International – Tier 1", "International – Tier 2"] as const
export type PerDiem = (typeof PER_DIEM_BANDS)[number]

export const EXPENSE_CATEGORIES = [
  { key: "tickets", label: "Tickets" },
  { key: "lodging", label: "Stay" },
  { key: "incidentals", label: "Meals" },
  { key: "localConveyance", label: "Local travel" },
  { key: "misc", label: "Other" },
] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]["key"]

export const round2 = (n: number) => Math.round(n * 100) / 100

const DATE = /^\d{4}-\d{2}-\d{2}$/
const asDate = (s: string | null | undefined) =>
  s && DATE.test(s) && new Date(`${s}T00:00:00Z`).toJSON()?.startsWith(s) ? new Date(`${s}T00:00:00Z`) : null

export type TravelRequestInput = {
  fromCity: string
  toCity: string
  departureDate: string
  returnDate: string
  purpose: string
  billable: boolean
  customerName?: string | null
  perDiem?: string | null
  visaAgreed: boolean
}

/** Checks a travel request before it is saved. The same message is shown on the form and the server. */
export function validateRequest(v: TravelRequestInput): { ok: true } | { problem: string } {
  if (!v.fromCity?.trim()) return { problem: "Enter the city you travel from" }
  if (!v.toCity?.trim()) return { problem: "Enter the city you travel to" }
  const from = asDate(v.departureDate)
  if (!from) return { problem: "Enter a valid departure date" }
  const to = asDate(v.returnDate)
  if (!to) return { problem: "Enter a valid return date" }
  if (to < from) return { problem: "The return date cannot be before the departure date" }
  if (!v.purpose?.trim()) return { problem: "Enter the purpose of the visit" }
  if (v.billable && !v.customerName?.trim()) return { problem: "Enter the customer name for billable travel" }
  if (v.perDiem && !(PER_DIEM_BANDS as readonly string[]).includes(v.perDiem)) return { problem: "Choose a per diem from the list" }
  return { ok: true }
}

export type TravelExpenseInput = {
  placeOfVisit: string
  tripStartDate: string
  tripEndDate: string
  purpose: string
  totalAmount: number
  tickets?: number
  lodging?: number
  incidentals?: number
  localConveyance?: number
  misc?: number
}

/** The sum of the expense's parts. The total amount must match it when any part is filled in. */
export const partsTotal = (e: Partial<Record<ExpenseCategory, number>>) =>
  round2((e.tickets ?? 0) + (e.lodging ?? 0) + (e.incidentals ?? 0) + (e.localConveyance ?? 0) + (e.misc ?? 0))

/** Checks a travel expense before it is saved. */
export function validateExpense(v: TravelExpenseInput): { ok: true } | { problem: string } {
  if (!v.placeOfVisit?.trim()) return { problem: "Enter the place of visit" }
  const from = asDate(v.tripStartDate)
  if (!from) return { problem: "Enter a valid trip start date" }
  const to = asDate(v.tripEndDate)
  if (!to) return { problem: "Enter a valid trip end date" }
  if (to < from) return { problem: "The trip end date cannot be before the start date" }
  if (!v.purpose?.trim()) return { problem: "Enter the purpose of the visit" }
  const amounts = [v.totalAmount, v.tickets, v.lodging, v.incidentals, v.localConveyance, v.misc]
  if (amounts.some((n) => n != null && (!Number.isFinite(n) || n < 0))) return { problem: "Amounts cannot be negative" }
  if (!(v.totalAmount > 0)) return { problem: "Enter the total amount" }
  const parts = partsTotal(v)
  if (parts > 0 && round2(v.totalAmount) !== parts) return { problem: `The total (${round2(v.totalAmount)}) does not match the parts (${parts})` }
  return { ok: true }
}

/** Calendar days a trip covers, both ends included. 0 when the dates are missing or wrong. */
export function tripDays(fromIso: string, toIso: string): number {
  const from = asDate(fromIso)
  const to = asDate(toIso)
  return from && to && to >= from ? Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1 : 0
}

/** Only a pending record can be approved or rejected. */
export const canDecide = (status: TravelStatus) => status === "PENDING"

// The export uses the same wording people see on screen (statusLabel), so a CSV never says "Pending"
// where the page says "Waiting for manager", and the amount columns match the form's category names.
export const TRAVEL_REQUEST_HEAD = ["Travel ID", "Employee", "From", "To", "Departure", "Return", "Purpose", "Billable", "Customer", "Per diem", "Status", "Rejection reason"]

export type TravelRequestRow = {
  number: number | null; name: string; fromCity: string; toCity: string
  departureDate: string; returnDate: string; purpose: string
  billable: boolean; customerName: string | null; perDiem: string | null; status: TravelStatus
  rejectionNote?: string | null
}

export function requestCsvRow(r: TravelRequestRow): (string | number)[] {
  return [r.number ?? "", r.name, r.fromCity, r.toCity, r.departureDate, r.returnDate, r.purpose, r.billable ? "Yes" : "No", r.customerName ?? "", r.perDiem ?? "", statusLabel(r.status, "requests"), r.rejectionNote ?? ""]
}

export const TRAVEL_EXPENSE_HEAD = ["Expense ID", "Employee", "Place of visit", "Trip start", "Trip end", "Purpose", "Tickets", "Stay", "Meals", "Local travel", "Other", "Total", "Status", "Currency", "Linked request", "Paid on", "Rejection reason"]

export type TravelExpenseRow = {
  number: number | null; name: string; placeOfVisit: string; tripStartDate: string; tripEndDate: string; purpose: string
  tickets: number; lodging: number; incidentals: number; localConveyance: number; misc: number; totalAmount: number; status: TravelStatus
  currency?: string; requestCode?: string | null; paidText?: string | null; rejectionNote?: string | null
}

export function expenseCsvRow(e: TravelExpenseRow): (string | number)[] {
  return [e.number ?? "", e.name, e.placeOfVisit, e.tripStartDate, e.tripEndDate, e.purpose, e.tickets, e.lodging, e.incidentals, e.localConveyance, e.misc, e.totalAmount, statusLabel(e.status, "expenses"), e.currency ?? "INR", e.requestCode ?? "", e.paidText ?? "", e.rejectionNote ?? ""]
}

export type TravelFilters = {
  status: TravelStatus[]
  q: string
  from: string
  to: string
  page: number
  size: number
}

export const TRAVEL_PANEL = ["status", "from", "to"] as const

/** Reads the travel tab's address. Anything not allowed falls back to the usual choice. */
export function readTravelFilters(sp: Search): TravelFilters {
  const text = (k: string, max = 100) => (typeof sp[k] === "string" ? sp[k]!.trim().slice(0, max) : "")
  const day = (k: string) => (isDay(text(k)) ? text(k) : "")
  return {
    status: TRAVEL_STATUSES.filter((s) => text("status", 400).split(",").includes(s)),
    q: text("q"),
    from: day("from"),
    to: day("to"),
    page: Math.min(10000, Math.max(1, Math.floor(Number(text("page"))) || 1)),
    size: PAGE_SIZES.find((n) => n === Number(text("size"))) ?? PAGE_SIZES[0],
  }
}

/** How many filters are set, for the "Filters (n)" button. */
export const travelFiltersInUse = (f: TravelFilters) => TRAVEL_PANEL.filter((k) => (Array.isArray(f[k]) ? (f[k] as string[]).length : !!f[k])).length

/* ---------------- Permissions (who can do what) ---------------- */

// The columns of the permissions table. We have no separate Finance role, so a "Finance admin" is an
// HR admin or the super admin; the matrix is a reference HR can tune, stored per workspace.
export const TRAVEL_ROLES = ["employee", "manager", "finance_admin", "hr_admin"] as const
export type TravelRole = (typeof TRAVEL_ROLES)[number]
export const TRAVEL_ROLE_LABEL: Record<TravelRole, { label: string; note: string }> = {
  employee: { label: "Employee", note: "own records" },
  manager: { label: "Manager", note: "own + reportees" },
  finance_admin: { label: "Finance admin", note: "everyone" },
  hr_admin: { label: "HR admin", note: "everyone" },
}

export type TravelAccessCell = { on: boolean; note?: string }
export type TravelAccessRow = { action: string; note: string; cells: Record<TravelRole, TravelAccessCell> }
const cell = (on: boolean, note?: string): TravelAccessCell => ({ on, note })
export const TRAVEL_ACCESS: TravelAccessRow[] = [
  { action: "Raise a travel request", note: "Add record in Travel requests", cells: { employee: cell(true), manager: cell(true), finance_admin: cell(true), hr_admin: cell(true) } },
  { action: "Submit an expense claim", note: "Add record in Travel expenses", cells: { employee: cell(true), manager: cell(true), finance_admin: cell(true), hr_admin: cell(true) } },
  { action: "Add a record for someone else", note: "e.g. for an employee without access", cells: { employee: cell(false), manager: cell(true, "reportees"), finance_admin: cell(true), hr_admin: cell(true) } },
  { action: "Edit before approval", note: "Change a draft or a pending request", cells: { employee: cell(true, "own"), manager: cell(true, "reportees"), finance_admin: cell(true), hr_admin: cell(true) } },
  { action: "Approve or reject", note: "Requests and claims", cells: { employee: cell(false), manager: cell(true, "reportees"), finance_admin: cell(true), hr_admin: cell(true) } },
  { action: "Mark a claim as paid", note: "After payment is made", cells: { employee: cell(false), manager: cell(false), finance_admin: cell(true), hr_admin: cell(true) } },
  { action: "See all records", note: "Every employee", cells: { employee: cell(false), manager: cell(false), finance_admin: cell(true), hr_admin: cell(true) } },
  { action: "Export", note: "Download as CSV", cells: { employee: cell(false), manager: cell(true, "own team"), finance_admin: cell(true), hr_admin: cell(true) } },
]

export const APPROVAL_RULES = [
  { title: "Travel requests", body: "Approved by the reporting manager. For overseas travel, tick the visa declaration on the form." },
  { title: "Expense claims", body: "Approved by the reporting manager, then checked and paid by a Finance admin, who cannot pay their own claim." },
  { title: "Receipts", body: `Keep your receipts; a Finance admin may ask for them before paying. Claims must be sent within ${CLAIM_WINDOW_DAYS} days of the trip ending.` },
]
