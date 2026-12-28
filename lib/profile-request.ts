// Profile changes that an employee asks for and HR approves. Pure functions, no database access.
import { PAYMENT_FIELDS } from "@/lib/payment-fields"
import {
  LIST_NAMES, PROFILE_FIELDS, PROFILE_LISTS, parseField, parseRows, showDay,
  type ListField, type ListInput, type ListName, type Parsed, type Row,
} from "@/lib/profile-fields"
import { readRoles, roleLine } from "@/lib/work-roles"

/** The ones stored on the employee record itself. */
export const CORE_REQUEST_FIELDS: ListField[] = [
  { key: "firstName", label: "First name", type: "text", max: 80, required: true },
  { key: "lastName", label: "Last name", type: "text", max: 80, required: true },
  { key: "dateOfBirth", label: "Date of birth", type: "date", max: 10 },
  { key: "maritalStatus", label: "Marital status", type: "text", max: 40 },
]
export const REQUEST_FIELDS: ListField[] = [...CORE_REQUEST_FIELDS, ...PROFILE_FIELDS.filter((f) => f.request)]

/** What is stored now, as text. */
export type Details = { fields: Record<string, string>; lists: Record<ListName, Row[]> }
/** What should become different. Only the differences are kept. */
export type Changes = { fields: Record<string, string>; lists: Partial<Record<ListName, ListInput>> }
export type SentChanges = {
  fields?: Record<string, string>
  lists?: Partial<Record<ListName, ListInput>>
  payment?: Record<string, string> // handled apart, see server/profile-requests.ts
}

const text = (v: string | null | undefined) => v ?? ""

/**
 * Works out the request from what the form sent. The form sends only what the person touched;
 * the rest of a request that is already waiting is kept. Null: nothing left to ask for.
 */
export function buildChanges(current: Details, waiting: Changes | null, sent: SentChanges): Parsed<Changes | null> {
  const changes: Changes = { fields: {}, lists: {} }

  const wanted = { ...waiting?.fields, ...sent.fields }
  for (const f of REQUEST_FIELDS) {
    if (!(f.key in wanted)) continue
    const r = parseField(f, wanted[f.key])
    if (!r.ok) return r
    if (f.required && !r.value) return { ok: false, message: `${f.label} is required` }
    if (text(r.value) !== text(current.fields[f.key])) changes.fields[f.key] = text(r.value)
  }

  for (const name of LIST_NAMES) {
    const list = sent.lists?.[name] ?? waiting?.lists[name]
    if (!list) continue
    const parsed = parseRows(name, list.rows)
    if (!parsed.ok) return parsed
    const now = new Map(current.lists[name].map((r) => [r.id, r]))
    const rows: Row[] = []
    for (const { id, values } of parsed.value) {
      const row = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, text(v)]))
      if (!id) rows.push(row)
      else if (now.has(id) && Object.keys(row).some((k) => row[k] !== text(now.get(id)![k]))) rows.push({ ...row, id })
    }
    const removed = list.removed.filter((id) => now.has(id))
    if (rows.length || removed.length) changes.lists[name] = { rows, removed }
  }

  return { ok: true, value: changedKeys(changes).length ? changes : null }
}

/** The keys of the details a request touches, for example ["lastName", "education"]. */
export const changedKeys = (c: Changes) => [...Object.keys(c.fields), ...LIST_NAMES.filter((n) => c.lists[n])]

export const labelsOf = (keys: string[]) =>
  keys.map((k) => [...REQUEST_FIELDS, ...PROFILE_FIELDS, ...PAYMENT_FIELDS].find((f) => f.key === k)?.label ?? PROFILE_LISTS[k as ListName]?.title ?? k)

/** The stored details with the waiting request on top: what the employee's form starts with. */
export function withChanges(current: Details, c: Changes | null) {
  const lists = Object.fromEntries(
    LIST_NAMES.map((name) => {
      const change = c?.lists[name]
      const edited = new Map((change?.rows ?? []).filter((r) => r.id).map((r) => [r.id, r]))
      const kept = current.lists[name].filter((r) => !change?.removed.includes(r.id!)).map((r) => edited.get(r.id) ?? r)
      return [name, { rows: [...kept, ...(change?.rows ?? []).filter((r) => !r.id)], removed: change?.removed ?? [] }]
    })
  ) as Record<ListName, ListInput>
  return { fields: { ...current.fields, ...c?.fields }, lists }
}

export type ChangeLine = { label: string; from: string; to: string }

/** Old and new values next to each other, for the person who decides. */
export function describeChanges(current: Details, c: Changes, day = showDay): ChangeLine[] {
  const show = (f: { type: string }, v: string | undefined) =>
    !v ? text(v) : f.type === "date" ? day(v) : f.type === "roles" ? readRoles(v).map((r) => roleLine(r, day)).join("\n") : text(v)
  const lines: ChangeLine[] = REQUEST_FIELDS.filter((f) => f.key in c.fields).map((f) => ({
    label: f.label,
    from: show(f, current.fields[f.key]),
    to: show(f, c.fields[f.key]),
  }))
  for (const name of LIST_NAMES) {
    const change = c.lists[name]
    if (!change) continue
    const { title } = PROFILE_LISTS[name]
    // The summary fields follow from the roles, so only the roles are shown
    const fields = PROFILE_LISTS[name].fields.filter((f) => !f.derived)
    const line = (r: Row | undefined, keys = fields) =>
      r ? keys.filter((f) => r[f.key]).map((f) => `${f.label}: ${show(f, r[f.key])}`).join("\n") : ""
    for (const r of change.rows) {
      const old = r.id ? current.lists[name].find((x) => x.id === r.id) : undefined
      const differ = old ? fields.filter((f) => text(old[f.key]) !== text(r[f.key])) : fields
      lines.push({ label: old ? `${title}: ${old[fields[0].key]}` : `${title}: new`, from: line(old, differ), to: line(r, differ) })
    }
    for (const id of change.removed) {
      const old = current.lists[name].find((x) => x.id === id)
      if (old) lines.push({ label: `${title}: remove`, from: line(old), to: "" })
    }
  }
  return lines
}
