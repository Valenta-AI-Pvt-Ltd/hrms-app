// Onboarding form templates: HR builds reusable, country-specific templates that add extra document
// requirements and custom fields on top of the fixed candidate form. Pure helpers and validation here;
// the database work is in server/form-templates.ts.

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

/** Countries HR can target a template at. Leaving it blank means the template fits any country. */
export const COUNTRIES = [
  "India", "United Kingdom", "United States", "Australia", "New Zealand",
  "Singapore", "United Arab Emirates", "Canada", "Philippines", "Germany",
] as const
export type Country = (typeof COUNTRIES)[number]

export const MAX_FIELDS = 60
export const MAX_OPTIONS = 30
export const MAX_SECTIONS = 20

/** The heading shown for fields that are not put in a named section. */
export const DEFAULT_SECTION = "General"

export type FieldDraft = {
  id?: string // existing field id, when editing
  key?: string // existing stable key; generated from the label when new
  label: string
  type: FieldType
  required: boolean
  options: string[]
  help: string
  section?: string // heading this field sits under; blank = General
}

export type TemplateMeta = { name: string; country: string; description: string }

/** A template with its fields, as the HR editor works with it. */
export type TemplateDetail = { id: string; name: string; country: string; description: string; isDefault: boolean; fields: FieldDraft[] }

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

export function validateTemplateMeta(m: TemplateMeta): Issue {
  const name = m.name.trim()
  if (!name) return { ok: false, error: "Give the template a name" }
  if (name.length > 120) return { ok: false, error: "The template name is too long" }
  const country = m.country.trim()
  if (country && !(COUNTRIES as readonly string[]).includes(country)) return { ok: false, error: "Choose a country from the list, or leave it as any country" }
  if (m.description.length > 500) return { ok: false, error: "The description is too long" }
  return { ok: true }
}

export function validateField(f: FieldDraft): Issue {
  const label = f.label.trim()
  if (!label) return { ok: false, error: "Every field needs a label" }
  if (label.length > 120) return { ok: false, error: `The label "${label.slice(0, 20)}…" is too long` }
  if (!(FIELD_TYPES as readonly string[]).includes(f.type)) return { ok: false, error: "Choose a field type" }
  if (f.help.length > 300) return { ok: false, error: "A field's help text is too long" }
  if ((f.section ?? "").length > 120) return { ok: false, error: "A section name is too long" }
  if (needsOptions(f.type)) {
    const opts = f.options.map((o) => o.trim()).filter(Boolean)
    if (opts.length < 1) return { ok: false, error: `"${label}" needs at least one option` }
    if (opts.length > MAX_OPTIONS) return { ok: false, error: `"${label}" has too many options` }
    if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) return { ok: false, error: `"${label}" has duplicate options` }
    if (opts.some((o) => o.length > 120)) return { ok: false, error: `An option in "${label}" is too long` }
  }
  return { ok: true }
}

/** Validate a whole set of fields, and confirm their keys are unique within the template. */
export function validateFields(fields: FieldDraft[]): Issue {
  if (fields.length > MAX_FIELDS) return { ok: false, error: `A template can have at most ${MAX_FIELDS} fields` }
  for (const f of fields) {
    const one = validateField(f)
    if (!one.ok) return one
  }
  const keys = fields.map((f) => (f.key?.trim() ? f.key.trim() : slugify(f.label)))
  if (new Set(keys).size !== keys.length) return { ok: false, error: "Two fields have the same name — rename one so they are distinct" }
  return { ok: true }
}

/** Clean a field for saving: trim text and drop options the type does not use. */
export function normalizeField(f: FieldDraft, order: number): { key: string; label: string; type: FieldType; required: boolean; options: string[]; help: string | null; section: string | null; order: number } {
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
  }
}

/** The section name a field belongs to, with blanks folded to the default heading. */
export const sectionOf = (f: FieldDraft): string => (f.section ?? "").trim() || DEFAULT_SECTION

/** The ordered, de-duplicated list of section names used by a set of fields. */
export function sectionNames(fields: FieldDraft[]): string[] {
  const seen: string[] = []
  for (const f of fields) {
    const s = sectionOf(f)
    if (!seen.includes(s)) seen.push(s)
  }
  return seen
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

/**
 * A ready-to-edit starting template: a few sensible sections and fields HR can rename, extend or remove.
 * It is created as an ordinary template, so nothing here is fixed once HR has it.
 */
export const DEFAULT_TEMPLATE: { name: string; country: string; description: string; fields: FieldDraft[] } = {
  name: "Standard onboarding",
  country: "",
  description: "A starting set of sections and fields. Rename, add to or remove anything to fit your process.",
  fields: [
    { label: "Full name", type: "TEXT", required: true, options: [], help: "As it should appear on official records", section: "Personal details" },
    { label: "Date of birth", type: "DATE", required: true, options: [], help: "", section: "Personal details" },
    { label: "Gender", type: "DROPDOWN", required: false, options: ["Female", "Male", "Other", "Prefer not to say"], help: "", section: "Personal details" },
    { label: "Blood group", type: "TEXT", required: false, options: [], help: "", section: "Personal details" },
    { label: "Current address", type: "TEXTAREA", required: true, options: [], help: "", section: "Address" },
    { label: "Permanent address", type: "TEXTAREA", required: false, options: [], help: "Leave blank if same as current", section: "Address" },
    { label: "Highest qualification", type: "TEXT", required: true, options: [], help: "", section: "Education" },
    { label: "Degree certificate", type: "FILE", required: true, options: [], help: "PDF or image", section: "Education" },
    { label: "Most recent employer", type: "TEXT", required: false, options: [], help: "", section: "Work experience" },
    { label: "Experience / relieving letter", type: "FILE", required: false, options: [], help: "", section: "Work experience" },
    { label: "National ID (Aadhaar)", type: "FILE", required: true, options: [], help: "", section: "Documents" },
    { label: "Tax ID (PAN)", type: "FILE", required: true, options: [], help: "", section: "Documents" },
    { label: "Passport-size photo", type: "FILE", required: true, options: [], help: "", section: "Documents" },
  ],
}
