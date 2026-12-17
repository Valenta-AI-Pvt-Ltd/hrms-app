import "server-only"
import { SHORT_DATE } from "@/lib/display"
import { getDisplay } from "@/lib/preferences"
import { Prisma } from "@prisma/client"
import { AuthError, type Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { unscopedPrisma } from "@/lib/prisma"
import type { Values } from "@/lib/profile-fields"
import {
  entryCode, entryLines, isFormName, mayAdd, mayChange, parseEntry, RELATED_FORMS, statusAfterSave,
  type EntryStatus, type FormName, type Line,
} from "@/lib/related-forms"
import { discard } from "@/server/documents"
import { PROFILE_REVIEWERS } from "@/server/profile-requests"

type Db = Prisma.TransactionClient
export const FORM_REQUEST_LIMIT = 50
const CHANGED = "This entry was just changed by somebody else. Reload the page and try again."

const whoIs = (actor: Actor, employeeId: string) => ({ isHr: PROFILE_REVIEWERS.includes(actor.role), isSelf: actor.employeeId === employeeId })
const read = (json: Prisma.JsonValue) => json as Values
const nameOf = (form: FormName, number: number | null) => [RELATED_FORMS[form].title, entryCode(form, number)].filter(Boolean).join(" ")

type LogName = "formAdded" | "formChanged" | "formDeleted" | "formApproved" | "formRejected"
// Which form and which details, never their values
const log = (tx: Db, actor: Actor, action: LogName, e: { id: string; employeeId: string; form: string }, details?: string[]) =>
  audit(tx, actor, {
    action: AUDIT_ACTIONS[action],
    entity: "employee",
    entityId: e.employeeId,
    after: { form: e.form, entry: e.id, ...(details ? { details } : {}) },
  })

async function find(tx: Db, actor: Actor, id: string) {
  const row = await tx.employeeForm.findFirst({ where: { id, orgId: actor.orgId } })
  if (!row || !isFormName(row.form)) throw new UserError("This entry was deleted. Reload the page.")
  return { ...row, form: row.form }
}

type Stamp = { by: string; at: string }
export type EntryRow = {
  id: string
  form: FormName
  code: string
  values: Values
  lines: Line[]
  status: EntryStatus
  reason: string | null
  version: string
  added: Stamp
  modified: Stamp | null
  decided: string | null // "Approved by Hema Shah, 15 Dec 2026"
}

/** All related forms of one person, newest first. The page decides who may see them. */
export async function entryRows(orgId: string, employeeId: string): Promise<EntryRow[]> {
  const rows = await unscopedPrisma.employeeForm.findMany({ where: { orgId, employeeId }, orderBy: { createdAt: "desc" } })
  const ids = [...new Set(rows.flatMap((r) => [r.createdById, r.changedById, r.reviewedById]).filter((x) => x !== null))]
  const users = await unscopedPrisma.user.findMany({ where: { orgId, id: { in: ids } }, select: { id: true, name: true } })
  const by = (id: string | null) => users.find((u) => u.id === id)?.name ?? "Unknown"
  const show = await getDisplay()
  const stamp = (id: string | null, d: Date): Stamp => ({ by: by(id), at: `${show.on(d)}, ${show.time(d)}` })
  return rows.flatMap((r) => {
    if (!isFormName(r.form)) return []
    const values = read(r.values)
    return {
      id: r.id,
      form: r.form,
      code: entryCode(r.form, r.number),
      values,
      lines: entryLines(r.form, values, (d) => show.day(d)),
      status: r.status,
      reason: r.reason,
      version: r.updatedAt.toISOString(),
      added: stamp(r.createdById, r.createdAt),
      modified: r.changedAt && stamp(r.changedById, r.changedAt),
      decided: r.reviewedAt && `${r.status === "REJECTED" ? "Rejected" : "Approved"} by ${by(r.reviewedById)}, ${show.on(r.reviewedAt)}`,
    }
  })
}

type Target = { employeeId: string; form: FormName; id?: string; version?: string }

/** Adds or changes one entry. asked: it now waits for HR, who should be told. */
export async function saveEntry(tx: Db, actor: Actor, t: Target, input: Record<string, string>) {
  const { orgId, userId } = actor
  const who = whoIs(actor, t.employeeId)
  if (!mayAdd(who, t.form)) throw new AuthError("Not allowed")
  const parsed = parseEntry(t.form, input)
  if (!parsed.ok) throw new UserError(parsed.message)
  const values = parsed.value
  await checkTravel(tx, orgId, t.employeeId, values)

  if (t.id) {
    const row = await find(tx, actor, t.id)
    if (row.form !== t.form || row.employeeId !== t.employeeId) throw new AuthError("Not allowed")
    if (!mayChange(who, row.form, row.status)) throw new UserError("HR has already approved this. Ask HR to change it.")
    if (row.updatedAt.toISOString() !== t.version) throw new UserError(CHANGED)
    const before = read(row.values)
    const changed = Object.keys(values).filter((k) => (before[k] ?? null) !== values[k])
    const status = statusAfterSave(who, row.form, row.status)
    const asked = status === "PENDING" && row.status !== "PENDING"
    if (!changed.length && !asked) return { id: row.id, asked: false }
    const { count } = await tx.employeeForm.updateMany({
      where: { id: row.id, updatedAt: row.updatedAt },
      data: {
        values: values as Prisma.InputJsonObject,
        status,
        changedById: userId,
        changedAt: new Date(),
        ...(asked ? { reason: null, reviewedById: null, reviewedAt: null } : {}),
      },
    })
    if (!count) throw new UserError(CHANGED)
    await log(tx, actor, "formChanged", row, changed)
    return { id: row.id, asked }
  }

  const person = await tx.employee.findFirst({ where: { id: t.employeeId, orgId }, select: { id: true } })
  if (!person) throw new AuthError("Not found")
  const status = statusAfterSave(who, t.form)
  const row = await tx.employeeForm.create({
    data: {
      orgId,
      employeeId: t.employeeId,
      form: t.form,
      number: RELATED_FORMS[t.form].prefix ? await nextNumber(tx, orgId, t.form) : null,
      values: values as Prisma.InputJsonObject,
      status,
      createdById: userId,
      ...(status === "APPROVED" ? { reviewedById: userId, reviewedAt: new Date() } : {}),
    },
  })
  await log(tx, actor, "formAdded", row, Object.keys(values).filter((k) => values[k]))
  return { id: row.id, asked: status === "PENDING" }
}

// Two people adding at the same moment wait for each other here, so no number is given twice
async function nextNumber(tx: Db, orgId: string, form: FormName) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${orgId}:${form}`}))`
  const { _max } = await tx.employeeForm.aggregate({ where: { orgId, form }, _max: { number: true } })
  return (_max.number ?? 0) + 1
}

// An expense may name a travel request of the same person
async function checkTravel(tx: Db, orgId: string, employeeId: string, values: Values) {
  if (!values.travelId) return
  const number = Number(/^TR-(\d{1,9})$/.exec(values.travelId)?.[1] ?? 0)
  const found = await tx.employeeForm.findFirst({ where: { orgId, employeeId, form: "travelRequest", number }, select: { id: true } })
  if (!found) throw new UserError("Choose a travel request from the list")
}

/** Deletes an entry and its files. An employee does this to take back a request. */
export async function deleteEntry(actor: Actor, id: string, version: string) {
  const { orgId } = actor
  const files = await unscopedPrisma.$transaction(async (tx) => {
    const row = await find(tx, actor, id)
    const who = whoIs(actor, row.employeeId)
    if (!who.isHr && !who.isSelf) throw new AuthError("Not allowed")
    if (!mayChange(who, row.form, row.status)) throw new UserError("Only HR can delete this")
    if (row.form === "travelRequest") {
      const used = await tx.employeeForm.count({
        where: { orgId, employeeId: row.employeeId, form: "travelExpense", values: { path: ["travelId"], equals: entryCode(row.form, row.number) } },
      })
      if (used) throw new UserError("A travel expense belongs to this request. Change or delete the expense first.")
    }
    // Claim the row first, so no file can be added to it any more
    const { count } = await tx.employeeForm.updateMany({ where: { id, updatedAt: new Date(version) }, data: { changedById: actor.userId } })
    if (!count) throw new UserError(CHANGED)
    const docs = await tx.employeeDocument.findMany({ where: { orgId, formId: id }, select: { fileUrl: true } })
    await tx.employeeDocument.deleteMany({ where: { orgId, formId: id } })
    await tx.employeeForm.delete({ where: { id } })
    await log(tx, actor, "formDeleted", row)
    return docs.map((d) => d.fileUrl)
  })
  await Promise.all(files.map(discard))
}

/** Approves or rejects. version is the one the reviewer was looking at, as with profile changes. */
export async function decideEntry(tx: Db, actor: Actor, id: string, version: string, reason: string | null) {
  const row = await find(tx, actor, id)
  if (row.status !== "PENDING") throw new UserError("This request was already handled")
  if (row.employeeId === actor.employeeId) throw new UserError("You cannot decide on your own request")
  if (row.updatedAt.toISOString() !== version) throw new UserError("This request has changed. Reload the page and look at it again.")
  const { count } = await tx.employeeForm.updateMany({
    where: { id, status: "PENDING", updatedAt: row.updatedAt },
    data: { status: reason === null ? "APPROVED" : "REJECTED", reason, reviewedById: actor.userId, reviewedAt: new Date() },
  })
  if (!count) throw new UserError("This request was already handled")
  await log(tx, actor, reason === null ? "formApproved" : "formRejected", row)
  return { employeeId: row.employeeId, what: nameOf(row.form, row.number) }
}

export type FormRequestRow = {
  id: string
  version: string
  employeeId: string
  name: string
  employeeCode: string
  image: string | null
  sentOn: string
  mine: boolean
  what: string
  lines: Line[]
  files: { id: string; name: string }[]
}

const open = (orgId: string) => ({ orgId, status: "PENDING" as const, employee: { status: { not: "SEPARATED" as const } } })
export const countFormRequests = (orgId: string) => unscopedPrisma.employeeForm.count({ where: open(orgId) })

/** The requests waiting for HR. Empty for everybody else. */
export async function formRequestRows(actor: Actor): Promise<FormRequestRow[]> {
  if (!PROFILE_REVIEWERS.includes(actor.role)) return []
  const rows = await unscopedPrisma.employeeForm.findMany({
    where: open(actor.orgId),
    orderBy: { createdAt: "asc" },
    take: FORM_REQUEST_LIMIT,
    include: {
      employee: { select: { firstName: true, lastName: true, employeeCode: true, user: { select: { image: true } } } },
      documents: { select: { id: true, name: true }, orderBy: { createdAt: "asc" } },
    },
  })
  const show = await getDisplay()
  return rows.flatMap((r) =>
    isFormName(r.form)
      ? {
          id: r.id,
          version: r.updatedAt.toISOString(),
          employeeId: r.employeeId,
          name: `${r.employee.firstName} ${r.employee.lastName}`,
          employeeCode: r.employee.employeeCode,
          image: r.employee.user.image,
          sentOn: show.on(r.changedAt ?? r.createdAt, SHORT_DATE),
          mine: r.employeeId === actor.employeeId,
          what: nameOf(r.form, r.number),
          lines: entryLines(r.form, read(r.values), (d) => show.day(d)),
          files: r.documents,
        }
      : []
  )
}
