import "server-only"
import { Prisma } from "@prisma/client"
import { diffFields, UserError } from "@/lib/employee-edit"
import {
  LIST_NAMES, PROFILE_FIELDS, PROFILE_LISTS, MAX_ROWS, parseProfile, parseRows, toInput,
  type ListInput, type ListName, type Values,
} from "@/lib/profile-fields"
import type { AuditFields } from "@/lib/audit"
import { readRoles, rolesText } from "@/lib/work-roles"

const ACTIVE = ["ACTIVE", "ON_LEAVE", "NOTICE_PERIOD"] as const

type Db = Prisma.TransactionClient
type Stored = { id: string } & Record<string, unknown>
// The three row tables are used in the same way
type Table = {
  findMany(a: object): Promise<Stored[]>
  create(a: object): Promise<unknown>
  update(a: object): Promise<unknown>
  deleteMany(a: object): Promise<unknown>
}
const table = (db: Db, name: ListName) =>
  ({ workExperience: db.employeeWorkExperience, education: db.employeeEducation, dependents: db.employeeDependent })[name] as unknown as Table

const ORDER_BY: Record<ListName, object> = {
  workExperience: [{ fromDate: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }],
  education: [{ completionDate: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }],
  dependents: { createdAt: "asc" },
}

const ALL_FIELDS = [...PROFILE_FIELDS, ...LIST_NAMES.flatMap((n) => PROFILE_LISTS[n].fields)]
const DATES = new Set(ALL_FIELDS.filter((f) => f.type === "date").map((f) => f.key))
const ROLES = new Set(ALL_FIELDS.filter((f) => f.type === "roles").map((f) => f.key))
// Roles are text in the form and JSON in the database
const toDb = (values: Values, keys = Object.keys(values)) =>
  Object.fromEntries(
    keys.map((k) => [
      k,
      ROLES.has(k) ? (values[k] ? readRoles(values[k]) : Prisma.DbNull) : DATES.has(k) && values[k] ? new Date(`${values[k]}T00:00:00Z`) : values[k],
    ])
  )
const fromDb = (type: string, v: unknown) => (type === "roles" ? rolesText(readRoles(v)) : toInput(v))

/** The rows of one list as the form and the page use them: every value is text. */
export async function listRows(db: Db, orgId: string, employeeId: string, name: ListName) {
  const rows = await table(db, name).findMany({ where: { orgId, employeeId }, orderBy: ORDER_BY[name] })
  return rows.map((r) => ({ id: r.id, ...Object.fromEntries(PROFILE_LISTS[name].fields.map((f) => [f.key, fromDb(f.type, r[f.key])])) }) as { id: string } & Record<string, string>)
}

/** The extra details as text. Pass only the keys this viewer may see. */
export async function profileValues(db: Db, orgId: string, employeeId: string, keys: string[]): Promise<Record<string, string>> {
  if (!keys.length) return {}
  const row = await db.employeeProfile.findFirst({
    where: { orgId, employeeId },
    select: Object.fromEntries(keys.map((k) => [k, true])) as Prisma.EmployeeProfileSelect,
  })
  return Object.fromEntries(keys.map((k) => [k, toInput((row as Record<string, unknown> | null)?.[k])]))
}

export type DetailsInput = { profile?: Record<string, string>; lists?: Partial<Record<ListName, ListInput>> }

/**
 * Saves the extra details inside the caller's transaction and returns what to write in the audit
 * log, or null when nothing changed. Lists are saved for HR only.
 */
export async function saveDetails(
  tx: Db,
  orgId: string,
  employeeId: string,
  input: DetailsInput,
  who: "hr" | "own"
): Promise<{ changed: string[]; before: AuditFields; after: AuditFields } | null> {
  const changed: string[] = []
  const before: AuditFields = {}
  const after: AuditFields = {}

  const parsed = parseProfile(input.profile ?? {}, who)
  if (!parsed.ok) throw new UserError(parsed.message)
  const next = parsed.value
  const keys = Object.keys(next)
  if (keys.length) {
    const now = await profileValues(tx, orgId, employeeId, keys)
    const prev: Values = Object.fromEntries(keys.map((k) => [k, now[k] || null]))
    const diff = diffFields(prev, next)
    if (next.buddyId && diff.includes("buddyId")) {
      if (next.buddyId === employeeId) throw new UserError("A person cannot be their own buddy")
      const ok = await tx.employee.findFirst({ where: { id: next.buddyId, orgId, status: { in: [...ACTIVE] } }, select: { id: true } })
      if (!ok) throw new UserError("Choose a buddy from the list")
    }
    if (diff.length) {
      const data = toDb(next, diff)
      await tx.employeeProfile.upsert({
        where: { employeeId },
        create: { orgId, employeeId, ...data },
        update: data,
      })
      for (const f of PROFILE_FIELDS) {
        if (!diff.includes(f.key)) continue
        changed.push(f.key)
        if (f.secret) continue
        before[f.key] = prev[f.key] ?? ""
        after[f.key] = next[f.key] ?? ""
      }
    }
  }

  if (who === "hr")
    for (const name of LIST_NAMES) {
      const list = input.lists?.[name]
      if (list && (await saveRows(tx, orgId, employeeId, name, list))) changed.push(name)
    }

  return changed.length ? { changed, before, after } : null
}

async function saveRows(tx: Db, orgId: string, employeeId: string, name: ListName, input: ListInput) {
  const { title } = PROFILE_LISTS[name]
  const parsed = parseRows(name, input.rows)
  if (!parsed.ok) throw new UserError(parsed.message)
  const t = table(tx, name)
  const stored = new Map((await listRows(tx, orgId, employeeId, name)).map((r) => [r.id, r]))
  let changed = false

  const removed = input.removed.filter((id) => stored.has(id))
  if (removed.length) {
    await t.deleteMany({ where: { orgId, employeeId, id: { in: removed } } })
    removed.forEach((id) => stored.delete(id))
    changed = true
  }
  if (stored.size + parsed.value.filter((r) => !r.id).length > MAX_ROWS) throw new UserError(`${title}: at most ${MAX_ROWS} rows`)

  for (const { id, values } of parsed.value) {
    if (!id) {
      await t.create({ data: { orgId, employeeId, ...toDb(values) } })
      changed = true
      continue
    }
    const row = stored.get(id)
    if (!row) throw new UserError(`${title}: somebody removed one of these rows. Reload the page and try again.`)
    const diff = diffFields(Object.fromEntries(Object.keys(values).map((k) => [k, row[k] || null])), values)
    if (!diff.length) continue
    await t.update({ where: { id }, data: toDb(values, diff) })
    changed = true
  }
  return changed
}
