// Sandbox: names, labels and the status rule. No server code here, so pages, forms and tests share it.
import { WEEKDAY_NAMES } from "@/lib/calendar"
import { ACCESS_ROLE_LABEL, type AccessRole } from "@/lib/joiners"

/** Every kind of configuration a sandbox copies, in the order changes are written to production. */
export const ITEM_TYPES = ["setting", "company", "department", "location", "leaveType", "onboardingAccess", "helpdeskCategory", "helpdeskFaq", "holiday"] as const
export type ItemType = (typeof ITEM_TYPES)[number]
export type ChangeKind = "CREATED" | "MODIFIED" | "DELETED"

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
export type Fields = Record<string, Json>
export type Item = { type: ItemType; id: string; fields: Fields }

/** The settings that can be tried and published. The others are saved but nothing in the app uses them yet. */
export const PUBLISHABLE_SETTINGS = ["weekendDays", "timesheetMaxRows", "leaveApprover", "timesheetApprover", "approvalReminderDays", "geofence", "ai", "dateFormat"] as const
export type PublishableSetting = (typeof PUBLISHABLE_SETTINGS)[number]
export const COMPANY_FIELDS = ["name", "domain", "country", "currency", "timezone"] as const
export type CompanyField = (typeof COMPANY_FIELDS)[number]
export const LEAVE_TYPE_FIELDS = ["name", "code", "description", "daysAllowed", "isPaid", "lopWhenShort", "carryForward", "maxCarry", "accrual", "lapseEachPeriod", "color", "isActive"] as const

/** Fields that point at another record, and what kind of record. */
export const REFS: Partial<Record<ItemType, Record<string, ItemType>>> = {
  holiday: { locationId: "location" },
  helpdeskFaq: { categoryId: "helpdeskCategory" },
}
/** A record that exists only in the sandbox so far. */
export const NEW_PREFIX = "new:"
export const isNewRef = (v: Json | undefined): v is string => typeof v === "string" && v.startsWith(NEW_PREFIX)

const SETTING_LABELS: Record<PublishableSetting, string> = {
  weekendDays: "Weekend days",
  timesheetMaxRows: "Most rows in a timesheet",
  leaveApprover: "Who approves leave",
  timesheetApprover: "Who approves timesheets",
  approvalReminderDays: "Approval reminder",
  geofence: "Check-in location rule",
  ai: "AI assistant",
  dateFormat: "Date format",
}
const COMPANY_LABELS: Record<CompanyField, string> = { name: "Company name", domain: "Company domain", country: "Country", currency: "Currency", timezone: "Time zone" }

const FIELD_LABELS: Record<string, string> = {
  value: "Value", name: "Name", code: "Code", description: "Description", daysAllowed: "Days a year", isPaid: "Paid", lopWhenShort: "Loss of pay when short",
  carryForward: "Carry forward", maxCarry: "Most days carried", accrual: "How days are given", lapseEachPeriod: "Unused first-half days lapse", color: "Colour", isActive: "Active",
  city: "City", country: "Country", state: "State", timezone: "Time zone", latitude: "Latitude", longitude: "Longitude", radiusM: "Office area (metres)",
  date: "Date", locationId: "Applies to", icon: "Icon", active: "Shown on Ask Us", order: "Position", question: "Question", answer: "Answer", categoryId: "Category",
  published: "Published", enabled: "Switched on", roles: "Roles that can use it", prompts: "Suggested questions",
}

/** Onboarding access cells are kept as one field each: "action|role". */
export const accessField = (action: string, role: string) => `${action}|${role}`

export function fieldLabel(type: ItemType, field: string): string {
  if (type === "onboardingAccess") {
    const [action, role] = field.split("|")
    return `${action}: ${ACCESS_ROLE_LABEL[role as AccessRole]?.label ?? role}`
  }
  return FIELD_LABELS[field] ?? field
}

export function moduleOf(type: ItemType, id: string): string {
  if (type === "setting") {
    if (id === "weekendDays") return "Holidays and working week"
    if (id === "leaveApprover" || id === "timesheetApprover" || id === "approvalReminderDays") return "Approvals"
    if (id === "geofence") return "Attendance"
    if (id === "dateFormat") return "Company"
    return "General"
  }
  const names: Record<Exclude<ItemType, "setting">, string> = {
    company: "Company", department: "Departments and locations", location: "Departments and locations", leaveType: "Leave policy",
    onboardingAccess: "Onboarding", helpdeskCategory: "Help desk", helpdeskFaq: "Help desk", holiday: "Holidays and working week",
  }
  return names[type]
}

const TYPE_LABELS: Record<ItemType, string> = {
  setting: "Setting", company: "Company detail", department: "Department", location: "Location", leaveType: "Leave type",
  onboardingAccess: "Access table", helpdeskCategory: "Ask Us category", helpdeskFaq: "FAQ", holiday: "Holiday",
}
export const typeLabel = (t: ItemType) => TYPE_LABELS[t]

export function itemName(type: ItemType, id: string, fields: Fields | null): string {
  if (type === "setting") return SETTING_LABELS[id as PublishableSetting] ?? id
  if (type === "company") return COMPANY_LABELS[id as CompanyField] ?? id
  if (type === "onboardingAccess") return "Who can do what in Onboarding"
  if (type === "holiday") return `${String(fields?.name ?? "Holiday")} (${String(fields?.date ?? "")})`
  if (type === "helpdeskFaq") return String(fields?.question ?? "FAQ")
  return String(fields?.name ?? "")
}

const VALUE_LABELS: Record<string, Record<string, string>> = {
  leaveApprover: { manager: "The person's manager", hr: "HR only" },
  timesheetApprover: { manager: "The person's manager", hr: "HR only" },
  geofence: { off: "Off", flag: "Allow with a reason", restrict: "Only inside the office area" },
  accrual: { YEARLY: "Once a year", HALF_YEARLY: "Every 6 months", MONTHLY: "Every month" },
}

/** A value as a person would read it. `refName` gives the name of a record another one points at. */
export function showValue(type: ItemType, id: string, field: string, v: Json | undefined, refName: (type: ItemType, id: string) => string): string {
  if (type === "holiday" && field === "locationId") return v ? `${refName("location", String(v))} only` : "Everyone"
  if (v === null || v === undefined || v === "") return "Not set"
  const ref = REFS[type]?.[field]
  if (ref) return refName(ref, String(v))
  if (type === "onboardingAccess") return v ? "Allowed" : "Not allowed"
  if (type === "setting" && id === "weekendDays" && Array.isArray(v)) return v.length ? v.map((d) => WEEKDAY_NAMES[Number(d)]).join(", ") : "No weekend"
  if (type === "setting" && id === "approvalReminderDays") return `After ${v} day${v === 1 ? "" : "s"}`
  const words = VALUE_LABELS[type === "setting" ? id : field]
  if (words && typeof v === "string") return words[v] ?? v
  if (typeof v === "boolean") return v ? "Yes" : "No"
  if (Array.isArray(v)) return v.length ? v.map((x) => String(x).replace(/_/g, " ").toLowerCase()).join(", ") : "None"
  if (typeof v === "object") return Object.entries(v).map(([k, x]) => `${k.replace(/_/g, " ").toLowerCase()}: ${Array.isArray(x) ? x.join("; ") : String(x)}`).join(" / ")
  return String(v)
}

/* ---------------- Status ---------------- */

export const SANDBOX_STATUS = {
  DRAFT: { label: "Draft", hint: "Nothing has been changed yet" },
  ACTIVE: { label: "Active", hint: "Has changes that are not validated yet" },
  TESTING: { label: "Testing", hint: "People are trying the changes" },
  READY: { label: "Ready for deployment", hint: "The current changes passed validation" },
  PUBLISHED: { label: "Published", hint: "Every change is in production" },
  ARCHIVED: { label: "Archived", hint: "Closed. Its history is kept" },
} as const
export type SandboxStatus = keyof typeof SANDBOX_STATUS

/** Worked out from what is true now, so it can never be out of step with the changes. */
export function sandboxStatus(s: { archived: boolean; pending: number; publishedBefore: boolean; testing: boolean; validatedNow: boolean; errors: number }): SandboxStatus {
  if (s.archived) return "ARCHIVED"
  if (s.pending === 0) return s.publishedBefore ? "PUBLISHED" : "DRAFT"
  if (s.validatedNow && s.errors === 0) return "READY"
  return s.testing ? "TESTING" : "ACTIVE"
}

/* ---------------- History ---------------- */

export const SANDBOX_EVENTS = {
  created: "sandbox.created",
  opened: "sandbox.opened",
  configChanged: "sandbox.config_changed",
  synced: "sandbox.synced",
  testingStarted: "sandbox.testing_started",
  testingStopped: "sandbox.testing_stopped",
  validated: "sandbox.validated",
  published: "sandbox.published",
  publishFailed: "sandbox.publish_failed",
  rolledBack: "sandbox.rolled_back",
  rollbackFailed: "sandbox.rollback_failed",
  reset: "sandbox.reset",
  archived: "sandbox.archived",
} as const
export type SandboxEventName = (typeof SANDBOX_EVENTS)[keyof typeof SANDBOX_EVENTS]
export const EVENT_LABELS: Record<SandboxEventName, string> = {
  "sandbox.created": "Sandbox created", "sandbox.opened": "Sandbox opened", "sandbox.config_changed": "Configuration changed", "sandbox.synced": "Updated from production",
  "sandbox.testing_started": "Testing started", "sandbox.testing_stopped": "Testing stopped", "sandbox.validated": "Changes validated", "sandbox.published": "Published to production",
  "sandbox.publish_failed": "Publish failed", "sandbox.rolled_back": "Publish undone", "sandbox.rollback_failed": "Undo failed", "sandbox.reset": "Sandbox reset", "sandbox.archived": "Sandbox archived",
}

/* ---------------- What pages show ---------------- */

export type ShownField = { label: string; production: string; sandbox: string }
export type ShownChange = {
  key: string; rev: string; type: ItemType; typeLabel: string; module: string; name: string; kind: ChangeKind
  fields: ShownField[]; conflict: string | null; needs: string[]; changesAllowance: boolean; by: string | null; at: string | null
}
export type CheckLevel = "pass" | "warning" | "error"
export type Check = { title: string; level: CheckLevel; message: string; fix?: string; keys: string[] }

export const SANDBOX_NAME_MAX = 60
export const SANDBOX_NOTE_MAX = 300
