// The related forms of a profile (assets, training, travel…), described once. The form, the checks
// on save, the profile page and the Approvals page all read this list. No database access here.
import { parseField, showDay, type Parsed, type Values } from "@/lib/profile-fields"

export type FormName = "asset" | "assetTakeHome" | "exitDetails" | "training" | "travelExpense" | "travelRequest"
export type FormField = {
  key: string
  label: string
  type: "text" | "long" | "date" | "choice" | "number" | "money" | "travel" // travel: one of the person's travel requests
  max: number
  required?: boolean
  options?: string[]
}
export type FormSpec = {
  title: string
  one: string
  request?: boolean // the employee fills it in and HR approves; everything else only HR fills in
  prefix?: string // gets a number by itself, for example TR-12
  file?: string // a type of lib/document-types.ts that can be attached
  order?: [string, string]
  fields: FormField[] // the first one is the title of an entry
}

const text = (key: string, label: string, more: Partial<FormField> = {}): FormField => ({ key, label, type: "text", max: 160, ...more })
const long = (key: string, label: string, more: Partial<FormField> = {}): FormField => ({ key, label, type: "long", max: 1000, ...more })
const date = (key: string, label: string, more: Partial<FormField> = {}): FormField => ({ key, label, type: "date", max: 10, ...more })
const choice = (key: string, label: string, options: string[], more: Partial<FormField> = {}): FormField => ({ key, label, type: "choice", max: 60, options, ...more })
const money = (key: string, label: string, more: Partial<FormField> = {}): FormField => ({ key, label, type: "money", max: 16, ...more })
const currency = choice("currency", "Currency", ["INR", "USD", "EUR", "GBP", "AED", "AUD", "CAD", "NZD", "SGD"])
const required = { required: true }

export const RELATED_FORMS: Record<FormName, FormSpec> = {
  asset: {
    title: "Asset",
    one: "asset",
    file: "asset_agreement",
    order: ["agreementStartDate", "returnDate"],
    fields: [
      text("assetName", "Asset name", required),
      date("agreementStartDate", "Agreement start date", required),
      date("returnDate", "Return date"),
      choice("status", "Status", ["In use", "Returned", "Lost", "Damaged"], required),
      long("additionalRequirement", "Additional requirement"),
    ],
  },
  assetTakeHome: {
    title: "Asset take home",
    one: "take home request",
    request: true,
    fields: [text("assetName", "Asset name", required), date("issueDate", "Issue date", required), long("purpose", "Purpose", required)],
  },
  exitDetails: {
    title: "Exit details",
    one: "exit details",
    fields: [
      text("reason", "Reason for leaving", required),
      date("separationDate", "Separation date", required),
      choice("workAgain", "Working for this organization again", ["Yes", "No", "Maybe"]),
      long("likedMost", "What did you like the most about the organization"),
      long("share", "Anything you wish to share"),
    ],
  },
  training: {
    title: "Training",
    one: "training",
    prefix: "TRN",
    order: ["startDate", "endDate"],
    fields: [
      text("title", "Title", required),
      choice("status", "Status", ["Planned", "In progress", "Completed", "Cancelled"], required),
      date("startDate", "Start date"),
      date("endDate", "End date"),
      { key: "days", label: "Time period in days", type: "number", max: 4 },
      text("owner", "Owner"),
      text("trainer", "Trainer"),
      text("venue", "Venue"),
      choice("source", "Training source", ["Internal", "External"]),
      money("cost", "Cost"),
      currency,
      long("description", "Description"),
    ],
  },
  travelExpense: {
    title: "Travel expense",
    one: "travel expense",
    request: true,
    file: "travel_receipt",
    fields: [
      text("title", "What was it for", required),
      { key: "travelId", label: "Travel request", type: "travel", max: 20 },
      date("expenseDate", "Date", required),
      choice("category", "Category", ["Flight", "Train or bus", "Taxi or fuel", "Hotel", "Food", "Other"], required),
      money("amount", "Amount", required),
      { ...currency, required: true },
      long("notes", "Notes"),
    ],
  },
  travelRequest: {
    title: "Travel request",
    one: "travel request",
    request: true,
    prefix: "TR",
    order: ["startDate", "endDate"],
    fields: [
      text("to", "To (place)", required),
      text("from", "From (place)", required),
      date("startDate", "Departure date", required),
      date("endDate", "Return date"),
      money("cost", "Estimated cost"),
      currency,
      long("purpose", "Purpose", required),
    ],
  },
}
export const FORM_NAMES = Object.keys(RELATED_FORMS) as FormName[]
export const isFormName = (v: string): v is FormName => Object.hasOwn(RELATED_FORMS, v)

export const entryCode = (form: FormName, number: number | null) => (number === null ? "" : `${RELATED_FORMS[form].prefix}-${number}`)

export type Who = { isHr: boolean; isSelf: boolean }
export type EntryStatus = "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN" | null // null: nothing to approve

// For their own requests, HR people are employees like everybody else: another HR person decides
const asHr = (who: Who, form: FormName) => who.isHr && !(who.isSelf && RELATED_FORMS[form].request)
export const mayAdd = (who: Who, form: FormName) => asHr(who, form) || (who.isSelf && !!RELATED_FORMS[form].request)
export const mayChange = (who: Who, form: FormName, status: EntryStatus) =>
  asHr(who, form) || (mayAdd(who, form) && (status === "PENDING" || status === "REJECTED"))
/** What a new or changed entry becomes. */
export function statusAfterSave(who: Who, form: FormName, before?: EntryStatus): EntryStatus {
  if (!RELATED_FORMS[form].request) return null
  if (!asHr(who, form)) return "PENDING"
  return before ?? "APPROVED"
}

/** Checks one entry. Anything that is not a field of the form is ignored. */
export function parseEntry(form: FormName, input: Record<string, string>): Parsed<Values> {
  const { fields, order } = RELATED_FORMS[form]
  const value: Values = {}
  for (const f of fields) {
    const r = parseField({ ...f, type: f.type === "date" ? "date" : "text" }, input[f.key])
    if (!r.ok) return r
    let v = r.value
    if (f.required && !v) return { ok: false, message: `${f.label} is required` }
    if (v && f.type === "choice" && !f.options?.includes(v)) return { ok: false, message: `${f.label}: choose one from the list` }
    if (v && f.type === "number" && !/^[1-9]\d*$/.test(v)) return { ok: false, message: `${f.label} must be a whole number above 0` }
    if (v && f.type === "money") {
      v = v.replace(/[, ]/g, "")
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(v)) return { ok: false, message: `${f.label} must be an amount, for example 1250.50` }
      if (f.required && Number(v) === 0) return { ok: false, message: `${f.label} must be above 0` }
    }
    value[f.key] = v
  }
  const amount = fields.find((f) => f.type === "money")
  if (amount && value[amount.key] && !value.currency) return { ok: false, message: "Choose the currency" }
  if (order) {
    const [a, b] = order.map((k) => value[k])
    const label = (k: string) => fields.find((f) => f.key === k)!.label
    if (a && b && b < a) return { ok: false, message: `${label(order[1])} cannot be before the ${label(order[0]).toLowerCase()}` }
  }
  return { ok: true, value }
}

export type Line = { label: string; value: string; wide: boolean }

/** The filled in details, ready to show. The currency is shown with the amount. */
export function entryLines(form: FormName, values: Values, day = showDay): Line[] {
  const { fields } = RELATED_FORMS[form]
  const lines: Line[] = []
  for (const f of fields) {
    const v = values[f.key]
    if (!v || f.key === "currency") continue
    const value =
      f.type === "date" ? day(v) : f.type === "money" ? `${values.currency ?? ""} ${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2 })}`.trim() : v
    lines.push({ label: f.label, value, wide: f.type === "long" })
  }
  return lines
}
