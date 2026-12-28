// Extra fields HR adds to a single candidate's onboarding form, on top of the fixed candidate form.
// Pure helpers and validation here; the database work is in server/form-templates.ts.

export const FIELD_TYPES = ["TEXT", "NUMBER", "EMAIL", "DATE", "DROPDOWN", "RADIO", "CHECKBOX", "FILE", "TEXTAREA"] as const
export type FieldType = (typeof FIELD_TYPES)[number]

export const FIELD_TYPE_LABEL: Record<FieldType, { label: string; hint: string }> = {
  TEXT: { label: "Text", hint: "A single line of text" },
  NUMBER: { label: "Number", hint: "Digits only" },
  EMAIL: { label: "Email", hint: "A valid email address" },
  DATE: { label: "Date", hint: "A date picker" },
  DROPDOWN: { label: "Dropdown", hint: "Pick one from a list" },
  RADIO: { label: "Radio buttons", hint: "Pick one of a few" },
  CHECKBOX: { label: "Checkboxes", hint: "Tick any that apply" },
  FILE: { label: "File upload", hint: "A document the candidate uploads" },
  TEXTAREA: { label: "Text area", hint: "A longer, multi-line answer" },
}

/** Types that need a list of options. */
export const CHOICE_TYPES: readonly FieldType[] = ["DROPDOWN", "RADIO", "CHECKBOX"]
export const needsOptions = (t: FieldType) => CHOICE_TYPES.includes(t)

export const MAX_FIELDS = 60
export const MAX_OPTIONS = 30

/** The heading shown for fields that are not put in a named section. */
export const DEFAULT_SECTION = "General"

/** Where HR sees answers to fields that were removed from a candidate's form. Reserved: no section may use it. */
export const REMOVED_SECTION = "Answers to removed fields"

/**
 * Which row of the access table protects a file uploaded to an extra field: "PAY" = "See previous payslips",
 * "ID" = "See ID documents". Chosen when the field is added; the stricter "PAY" is the default.
 */
export const FILE_ACCESS = ["PAY", "ID"] as const
export type FileAccess = (typeof FILE_ACCESS)[number]

export type FieldDraft = {
  id?: string // existing field id, when editing
  key?: string // existing stable key; generated from the label when new
  label: string
  type: FieldType
  required: boolean
  options: string[]
  help: string
  section?: string // heading this field sits under; blank = General
  fileAccess?: FileAccess // FILE fields only; defaults to "PAY"
}

/** A URL-safe, stable slug for a field, used as the response key. */
export function slugify(label: string): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50)
  return base || "field"
}

export type Issue = { ok: true } | { ok: false; error: string }

export function validateField(f: FieldDraft): Issue {
  const label = f.label.trim()
  if (!label) return { ok: false, error: "Every field needs a label" }
  if (label.length > 120) return { ok: false, error: `The label "${label.slice(0, 20)}…" is too long` }
  if (!(FIELD_TYPES as readonly string[]).includes(f.type)) return { ok: false, error: "Choose a field type" }
  if (f.help.length > 300) return { ok: false, error: "A field's help text is too long" }
  if ((f.section ?? "").length > 120) return { ok: false, error: "A section name is too long" }
  if ((f.section ?? "").trim().toLowerCase() === REMOVED_SECTION.toLowerCase()) return { ok: false, error: `"${REMOVED_SECTION}" is used by the app, choose another section name` }
  if (needsOptions(f.type)) {
    const opts = f.options.map((o) => o.trim()).filter(Boolean)
    if (opts.length < 1) return { ok: false, error: `"${label}" needs at least one option` }
    if (opts.length > MAX_OPTIONS) return { ok: false, error: `"${label}" has too many options` }
    if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) return { ok: false, error: `"${label}" has duplicate options` }
    if (opts.some((o) => o.length > 120)) return { ok: false, error: `An option in "${label}" is too long` }
  }
  return { ok: true }
}

/** Clean a field for saving: trim text and drop options the type does not use. */
export function normalizeField(f: FieldDraft, order: number): { key: string; label: string; type: FieldType; required: boolean; options: string[]; help: string | null; section: string | null; order: number; fileAccess: FileAccess } {
  const label = f.label.trim()
  const section = (f.section ?? "").trim()
  return {
    key: f.key?.trim() ? f.key.trim() : slugify(label),
    label,
    type: f.type,
    required: !!f.required,
    options: needsOptions(f.type) ? f.options.map((o) => o.trim()).filter(Boolean) : [],
    help: f.help.trim() || null,
    section: section && section !== DEFAULT_SECTION ? section : null,
    order,
    fileAccess: f.type === "FILE" && f.fileAccess === "ID" ? "ID" : "PAY",
  }
}

/** Group any fields that carry a `section` into ordered sections, blanks folded to the default heading. */
export function groupBySection<T extends { section?: string | null }>(fields: T[]): { name: string; fields: T[] }[] {
  const order: string[] = []
  const bucket = new Map<string, T[]>()
  for (const f of fields) {
    const s = (f.section ?? "").trim() || DEFAULT_SECTION
    if (!bucket.has(s)) { bucket.set(s, []); order.push(s) }
    bucket.get(s)!.push(f)
  }
  return order.map((name) => ({ name, fields: bucket.get(name)! }))
}

export type Answer = { ok: true; value: string } | { ok: false; error: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const LIMIT: Partial<Record<FieldType, number>> = { TEXTAREA: 5000, TEXT: 500 }

/**
 * Checks a candidate's answer against its field, the same rules the form follows, and returns it cleaned.
 * Empty is always allowed here: required fields are checked when the form is submitted. Not for FILE.
 */
export function checkAnswer(f: { label: string; type: FieldType | string; options: string[] }, raw: unknown): Answer {
  const v = (typeof raw === "string" ? raw : "").trim()
  const bad = (why: string): Answer => ({ ok: false, error: `${f.label}: ${why}` })
  if (f.type === "CHECKBOX") {
    if (!v) return { ok: true, value: "" }
    let list: unknown
    try { list = JSON.parse(v) } catch { return bad("choose from the list") }
    if (!Array.isArray(list) || list.some((x) => typeof x !== "string" || !f.options.includes(x))) return bad("choose from the list")
    const picked = f.options.filter((o) => (list as string[]).includes(o)) // in the field's order, no repeats
    return { ok: true, value: picked.length ? JSON.stringify(picked) : "" }
  }
  if (!v) return { ok: true, value: "" }
  switch (f.type) {
    case "NUMBER":
      return v.length <= 30 && Number.isFinite(Number(v)) ? { ok: true, value: v } : bad("enter a number")
    case "EMAIL":
      return v.length <= 254 && EMAIL.test(v) ? { ok: true, value: v.toLowerCase() } : bad("enter a valid email address")
    case "DATE": {
      const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null
      return d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? { ok: true, value: v } : bad("enter a valid date")
    }
    case "DROPDOWN":
    case "RADIO":
      return f.options.includes(v) ? { ok: true, value: v } : bad("choose from the list")
    default: {
      const max = LIMIT[f.type as FieldType] ?? 500
      return v.length <= max ? { ok: true, value: v } : bad(`keep it under ${max} characters`)
    }
  }
}
