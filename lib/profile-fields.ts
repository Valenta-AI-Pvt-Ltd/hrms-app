// The extra profile details, described once. The edit form, the checks on save, the profile page
// and the completion % all read this list. No database access here.
import { parseDay, validPhone, type FieldValue } from "@/lib/employee-edit"
import { parseRoles, readRoles, rolesSummary, rolesText } from "@/lib/work-roles"

export type FieldType = "text" | "long" | "date" | "phone" | "employee" | "roles" // roles: see lib/work-roles.ts, as text
export type ProfileSection = "skills" | "work" | "dates" | "personal" | "summary"

type InputField = { key: string; label: string; type: FieldType; max: number }

export type ProfileField = InputField & {
  section: ProfileSection
  own?: boolean // the employee may change it
  request?: boolean // the employee may ask for a change, which HR approves; everything else only HR
  team?: boolean // their manager sees it too; everything else only HR and the employee
  secret?: boolean // personal: the audit log keeps that it changed, not the value
  score?: boolean // counts for the completion %
  hideEmpty?: boolean // does not apply to everyone, so the profile shows it only when filled in
}

const date = (key: string, label: string): ProfileField => ({ key, label, type: "date", max: 10, section: "dates", hideEmpty: true })

export const PROFILE_FIELDS: ProfileField[] = [
  { key: "technicalSkills", label: "Technical skills", type: "long", max: 1000, section: "skills", own: true, team: true, score: true },
  { key: "applications", label: "Knowledge of applications", type: "long", max: 1000, section: "skills", own: true, team: true, score: true },
  { key: "nonTechnicalSkills", label: "Non-technical skills", type: "long", max: 1000, section: "skills", own: true, team: true, score: true },
  { key: "otherSkills", label: "Other skills", type: "long", max: 1000, section: "skills", own: true, team: true },

  { key: "workPhone", label: "Work phone (with country code)", type: "phone", max: 40, section: "work", team: true },
  { key: "currentWorkLocation", label: "Current work location", type: "text", max: 120, section: "work", team: true },
  { key: "hybridGroup", label: "Hybrid group", type: "text", max: 60, section: "work", team: true },
  { key: "noticePeriod", label: "Notice period", type: "text", max: 60, section: "work", team: true, score: true },
  { key: "totalExperience", label: "Total experience", type: "text", max: 60, section: "work", team: true, score: true },
  { key: "buddyId", label: "Assigned buddy", type: "employee", max: 100, section: "work", team: true },

  date("traineeJoinDate", "Trainee joining date"),
  date("trainingCompletionDate", "Training completion date"),
  date("probationEndDate", "Probation completion date"),
  date("probationExtStartDate", "Probation extension start date"),
  date("probationExtEndDate", "Probation extension end date"),
  date("pipStartDate", "PIP start date"),
  date("pipEndDate", "PIP end date"),
  date("resignationDate", "Date of resignation"),
  date("lastWorkingDay", "Last working day"),

  { key: "currentAddress", label: "Current address", type: "long", max: 500, section: "personal", own: true, secret: true, score: true },
  { key: "permanentAddress", label: "Permanent address", type: "long", max: 500, section: "personal", request: true, secret: true, score: true },
  { key: "emergencyContactName", label: "Emergency contact person", type: "text", max: 120, section: "personal", own: true, secret: true, score: true },
  { key: "emergencyContactPhone", label: "Emergency contact number", type: "phone", max: 40, section: "personal", own: true, secret: true, score: true },
  { key: "fathersName", label: "Father's name", type: "text", max: 120, section: "personal", request: true, secret: true, score: true },
  { key: "weddingDay", label: "Wedding day", type: "date", max: 10, section: "personal", request: true, secret: true, hideEmpty: true },
  { key: "passportNumber", label: "Passport number", type: "text", max: 40, section: "personal", request: true, secret: true },
  { key: "passportExpiry", label: "Passport expiry date", type: "date", max: 10, section: "personal", request: true, secret: true },

  { key: "experienceSummary", label: "Experience", type: "long", max: 2000, section: "summary", team: true },
]

export const fieldsOf = (section: ProfileSection) => PROFILE_FIELDS.filter((f) => f.section === section)

// An end date must not be before its start date
const ORDER = [
  ["probationExtStartDate", "probationExtEndDate"],
  ["pipStartDate", "pipEndDate"],
  ["resignationDate", "lastWorkingDay"],
  ["traineeJoinDate", "trainingCompletionDate"],
] as const

// Details with several rows
export type ListName = "workExperience" | "education" | "dependents"
// derived: worked out from the roles on save, so the form does not show it (see summarizeRoles)
export type ListField = InputField & { required?: boolean; derived?: boolean }

export const PROFILE_LISTS: Record<ListName, { title: string; one: string; fields: ListField[]; order?: [string, string] }> = {
  workExperience: {
    title: "Work experience",
    one: "job",
    order: ["fromDate", "toDate"],
    fields: [
      { key: "companyName", label: "Previous company name", type: "text", max: 160, required: true },
      { key: "roles", label: "Roles", type: "roles", max: 40000 },
      { key: "relevance", label: "Relevance", type: "text", max: 120 },
      // One line for the whole company, from the roles: the latest title, the first start, the last end
      { key: "jobTitle", label: "Job title", type: "text", max: 120, derived: true },
      { key: "fromDate", label: "From date", type: "date", max: 10, derived: true },
      { key: "toDate", label: "To date", type: "date", max: 10, derived: true },
      // Only entries from before roles have it; with roles, each role has its own description
      { key: "description", label: "Job description", type: "long", max: 2000, derived: true },
    ],
  },
  education: {
    title: "Education",
    one: "education",
    fields: [
      { key: "school", label: "School name", type: "text", max: 160, required: true },
      { key: "degree", label: "Degree / diploma", type: "text", max: 120 },
      { key: "fieldOfStudy", label: "Field(s) of study", type: "text", max: 160 },
      { key: "completionDate", label: "Date of completion", type: "date", max: 10 },
      { key: "notes", label: "Additional notes", type: "long", max: 1000 },
      { key: "interests", label: "Interests", type: "text", max: 300 },
    ],
  },
  dependents: {
    title: "Dependents",
    one: "dependent",
    fields: [
      { key: "name", label: "Name", type: "text", max: 120, required: true },
      { key: "relationship", label: "Relationship", type: "text", max: 60 },
      { key: "dateOfBirth", label: "Date of birth", type: "date", max: 10 },
    ],
  },
}
export const LIST_NAMES = Object.keys(PROFILE_LISTS) as ListName[]
export const MAX_ROWS = 30

export type Values = Record<string, FieldValue>
export type Row = { id?: string } & Record<string, string | undefined>
// removed: the rows taken out in the form. Rows that are simply not sent are left alone, so a form
// opened earlier cannot delete a row that somebody else added since.
export type ListInput = { rows: Row[]; removed: string[] }
export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string }

/** Checks one value. Empty becomes null. Dates stay "YYYY-MM-DD". */
export function parseField(f: InputField, raw: string | undefined): Parsed<FieldValue> {
  const v = (raw ?? "").trim()
  if (!v) return { ok: true, value: null }
  if (v.length > f.max) return { ok: false, message: `${f.label} is too long` }
  if (f.type === "date") {
    const d = parseDay(v)
    return d.ok ? { ok: true, value: d.day } : { ok: false, message: `${f.label} must be a valid date` }
  }
  if (f.type === "phone" && !validPhone(v)) return { ok: false, message: `${f.label} must have 7 to 15 digits` }
  if (f.type === "roles") {
    let raw: unknown
    try {
      raw = JSON.parse(v)
    } catch {
      return { ok: false, message: `${f.label} could not be read` }
    }
    const r = parseRoles(raw, "day")
    return r.ok ? { ok: true, value: rolesText(r.value) || null } : r
  }
  return { ok: true, value: v }
}

/**
 * With roles, the company's own title, dates and description follow from them. Without roles they
 * are kept as they were, so entries from before roles are not changed by being saved again.
 */
function summarizeRoles(values: Values) {
  const roles = readRoles(values.roles)
  if (!roles.length) return
  const s = rolesSummary(roles)
  Object.assign(values, { jobTitle: s.jobTitle, fromDate: s.fromDate, toDate: s.toDate, description: null })
}

/** Reads the details the person may change. Anything else that was sent is ignored. */
export function parseProfile(input: Record<string, string>, who: "hr" | "own"): Parsed<Values> {
  const value: Values = {}
  for (const f of PROFILE_FIELDS) {
    if (who === "own" && !f.own) continue
    if (!(f.key in input)) continue
    const r = parseField(f, input[f.key])
    if (!r.ok) return r
    value[f.key] = r.value
  }
  for (const [from, to] of ORDER) {
    const a = value[from]
    const b = value[to]
    if (a && b && b < a) return { ok: false, message: `${labelOf(to)} cannot be before the ${labelOf(from).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}` }
  }
  return { ok: true, value }
}

const labelOf = (key: string) => PROFILE_FIELDS.find((f) => f.key === key)?.label ?? key

export function parseRows(name: ListName, rows: Row[]): Parsed<{ id?: string; values: Values }[]> {
  const { title, fields, order } = PROFILE_LISTS[name]
  if (rows.length > MAX_ROWS) return { ok: false, message: `${title}: at most ${MAX_ROWS} rows` }
  const value = []
  for (const [i, row] of rows.entries()) {
    const values: Values = {}
    for (const f of fields) {
      const r = parseField(f, row[f.key])
      if (!r.ok) return { ok: false, message: `${title}, row ${i + 1}: ${r.message}` }
      if (f.required && !r.value) return { ok: false, message: `${title}, row ${i + 1}: ${f.label} is required` }
      values[f.key] = r.value
    }
    if ("roles" in values) summarizeRoles(values)
    if (order) {
      const [a, b] = [values[order[0]], values[order[1]]]
      if (a && b && b < a) return { ok: false, message: `${title}, row ${i + 1}: the to date cannot be before the from date` }
    }
    value.push({ id: row.id || undefined, values })
  }
  return { ok: true, value }
}

/** A database value as the form shows it. */
export const toInput = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "string" ? v : "")

export const showDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

/** Full years on a given day. */
export function ageOn(birth: Date, today: Date) {
  const years = today.getUTCFullYear() - birth.getUTCFullYear()
  const before = today.getUTCMonth() < birth.getUTCMonth() || (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())
  return before ? years - 1 : years
}
