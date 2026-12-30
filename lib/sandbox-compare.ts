import { createHash } from "crypto"
import { ITEM_TYPES, itemName, moduleOf, NEW_PREFIX, REFS, type ChangeKind, type Fields, type Item, type ItemType, type Json } from "@/lib/sandbox"

/*
 * Compares a sandbox with production. Three versions of every record are used: the values production
 * had when it was copied (base), and both sides now. That tells a change made in the sandbox apart
 * from one made in production since, so publishing never silently undoes newer production work.
 * Pure, no database access.
 */

export type Mapping = { type: ItemType; productionId: string; sandboxItemId: string; base: Fields }

export type Change = {
  key: string
  type: ItemType
  module: string
  name: string
  kind: ChangeKind
  productionId: string | null // empty for a record that production does not have
  sandboxItemId: string
  before: Fields | null // production now
  after: Fields | null // production after publishing; only for new records and changes
  changed: string[] // the fields that change
  conflict: string | null // production changed too: somebody must decide first
  rev: string // changes when either side changes, so a review that is out of date is noticed
}

/** Something only production changed since the copy. Nothing to publish; the sandbox can be brought up to date. */
export type ProductionChange = { key: string; type: ItemType; module: string; name: string; kind: ChangeKind; productionId: string; sandboxItemId: string | null; fields: Fields | null }

export type Comparison = { changes: Change[]; productionOnly: ProductionChange[]; unchanged: { key: string; type: ItemType; module: string; name: string }[] }

/** The same text for the same value, whatever order its keys were saved in. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`
  return JSON.stringify(v ?? null)
}
export const sameValue = (a: unknown, b: unknown) => stable(a) === stable(b)
export const hash = (v: unknown) => createHash("sha256").update(stable(v)).digest("hex").slice(0, 32)

export const differing = (a: Fields, b: Fields) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !sameValue(a[k], b[k]))
const pick = (f: Fields, keys: string[]): Fields => Object.fromEntries(keys.map((k) => [k, f[k] ?? null]))
export const keyOf = (type: ItemType, sandboxItemId: string) => `${type}:${sandboxItemId}`

/** Rewrites the fields that point at other records, using `to`. */
export function mapRefs(type: ItemType, fields: Fields, to: (ref: ItemType, id: string) => string): Fields {
  const refs = REFS[type]
  if (!refs) return fields
  const out = { ...fields }
  for (const [field, ref] of Object.entries(refs)) if (typeof out[field] === "string" && out[field]) out[field] = to(ref, out[field] as string)
  return out
}

/** `sandbox` holds the sandbox's own ids; they are turned into production ids here, or "new:id". */
export function compareConfigs(mappings: Mapping[], production: Item[], sandbox: Item[]): Comparison {
  const at = (type: ItemType, id: string) => `${type}:${id}`
  const prodOf = new Map(mappings.map((m) => [at(m.type, m.sandboxItemId), m.productionId]))
  const toProd = (type: ItemType, id: string) => prodOf.get(at(type, id)) ?? `${NEW_PREFIX}${id}`
  const prod = new Map(production.map((i) => [at(i.type, i.id), i.fields]))
  const sand = new Map(sandbox.map((i) => [at(i.type, i.id), mapRefs(i.type, i.fields, toProd)]))

  const out: Comparison = { changes: [], productionOnly: [], unchanged: [] }
  const add = (c: Omit<Change, "key" | "module" | "name" | "rev">, base: Fields | null, mine: Fields | null) =>
    out.changes.push({ ...c, key: keyOf(c.type, c.sandboxItemId), module: moduleOf(c.type, c.productionId ?? c.sandboxItemId), name: itemName(c.type, c.sandboxItemId, mine ?? c.before ?? base), rev: hash([c.kind, base, c.before, mine]) })

  for (const m of mappings) {
    const p = prod.get(at(m.type, m.productionId)) ?? null
    const s = sand.get(at(m.type, m.sandboxItemId)) ?? null
    const ids = { type: m.type, productionId: m.productionId, sandboxItemId: m.sandboxItemId }
    if (!p && !s) continue
    const prodMoved = !p || differing(m.base, p).length > 0
    const head = { type: m.type, module: moduleOf(m.type, m.productionId), key: keyOf(m.type, m.sandboxItemId) }

    if (!s) {
      add({ ...ids, kind: "DELETED", before: p, after: null, changed: [], conflict: prodMoved ? "Production changed this after the sandbox was copied" : null }, m.base, null)
      continue
    }
    const mine = differing(m.base, s)
    if (!p) {
      if (mine.length) add({ ...ids, kind: "MODIFIED", before: null, after: pick(s, mine), changed: mine, conflict: "Production deleted this after the sandbox was copied" }, m.base, s)
      else out.productionOnly.push({ ...head, ...ids, kind: "DELETED", name: itemName(m.type, m.productionId, s), fields: null })
      continue
    }
    // Only what the sandbox itself changed, and what production does not already have
    const changed = mine.filter((k) => !sameValue(s[k], p[k]))
    if (changed.length) {
      add({ ...ids, kind: "MODIFIED", before: p, after: pick(s, changed), changed, conflict: prodMoved ? "Production changed this after the sandbox was copied" : null }, m.base, s)
    } else if (differing(p, s).length) {
      out.productionOnly.push({ ...head, ...ids, kind: "MODIFIED", name: itemName(m.type, m.productionId, p), fields: p })
    } else {
      out.unchanged.push({ ...head, name: itemName(m.type, m.productionId, p) })
    }
  }

  const mappedS = new Set(mappings.map((m) => at(m.type, m.sandboxItemId)))
  const mappedP = new Set(mappings.map((m) => at(m.type, m.productionId)))
  for (const i of sandbox) {
    if (mappedS.has(at(i.type, i.id))) continue
    const s = sand.get(at(i.type, i.id))!
    add({ type: i.type, productionId: null, sandboxItemId: i.id, kind: "CREATED", before: null, after: s, changed: Object.keys(s), conflict: null }, null, s)
  }
  for (const i of production) {
    if (mappedP.has(at(i.type, i.id))) continue
    out.productionOnly.push({ key: `production:${at(i.type, i.id)}`, type: i.type, module: moduleOf(i.type, i.id), name: itemName(i.type, i.id, i.fields), kind: "CREATED", productionId: i.id, sandboxItemId: null, fields: i.fields })
  }

  const rank = (t: ItemType) => ITEM_TYPES.indexOf(t)
  const byName = (a: { type: ItemType; name: string }, b: { type: ItemType; name: string }) => rank(a.type) - rank(b.type) || a.name.localeCompare(b.name)
  out.changes.sort(byName)
  out.productionOnly.sort(byName)
  out.unchanged.sort(byName)
  return out
}

/** One value for the whole set of changes: a validation result counts only while it stays the same. */
export const changesRev = (changes: Change[]) => hash(changes.map((c) => [c.key, c.rev]).sort())

/** The other new records a change points at. They must be published before or together with it. */
export function needsOf(change: Change, changes: Change[]): string[] {
  const out: string[] = []
  for (const [field, ref] of Object.entries(REFS[change.type] ?? {})) {
    const v = change.after?.[field]
    if (typeof v === "string" && v.startsWith(NEW_PREFIX)) {
      const key = keyOf(ref, v.slice(NEW_PREFIX.length))
      if (changes.some((c) => c.key === key)) out.push(key)
    }
  }
  // A location can only go once its own holidays are gone
  if (change.type === "location" && change.kind === "DELETED")
    for (const c of changes) if (c.type === "holiday" && c.kind === "DELETED" && c.before?.locationId === change.productionId) out.push(c.key)
  return out
}

/** Deletions first, from the records that point to those they point at; then new and changed records the other way round. */
export function writeOrder<T extends { type: ItemType; kind: ChangeKind }>(changes: T[]): T[] {
  const rank = (c: T) => (c.kind === "DELETED" ? -1 - ITEM_TYPES.indexOf(c.type) : 1 + ITEM_TYPES.indexOf(c.type))
  return [...changes].sort((a, b) => rank(a) - rank(b))
}

/** Production as it would be after these changes. New records have the id "new:…". */
export function afterChanges(production: Item[], changes: Change[]): Item[] {
  const items = new Map(production.map((i) => [`${i.type}:${i.id}`, i]))
  for (const c of writeOrder(changes)) {
    const id = c.productionId ?? `${NEW_PREFIX}${c.sandboxItemId}`
    const k = `${c.type}:${id}`
    if (c.kind === "DELETED") items.delete(k)
    else items.set(k, { type: c.type, id, fields: { ...(items.get(k)?.fields ?? {}), ...(c.after as Record<string, Json>) } })
  }
  return [...items.values()]
}
