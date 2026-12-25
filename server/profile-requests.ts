import "server-only"
import { SHORT_DATE } from "@/lib/display"
import { getDisplay } from "@/lib/preferences"
import { Prisma, type Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { UserError } from "@/lib/employee-edit"
import { toInput, type ListName } from "@/lib/profile-fields"
import {
  buildChanges, changedKeys, CORE_REQUEST_FIELDS, describeChanges, labelsOf, REQUEST_FIELDS,
  type ChangeLine, type Changes, type Details, type SentChanges,
} from "@/lib/profile-request"
import { unscopedPrisma } from "@/lib/prisma"
import { listRows, profileValues, saveDetails } from "@/server/profile-details"
import { describePayment, paymentChanges } from "@/lib/payment-fields"
import { openPayment, readPayment, savePayment, sealPayment } from "@/server/payment-details"

export const PROFILE_REVIEWERS: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
export const PROFILE_REQUEST_LIMIT = 50

type Db = Prisma.TransactionClient
const CORE = CORE_REQUEST_FIELDS.map((f) => f.key)

/** Everything an employee may ask to change, as it is stored now. */
export async function currentDetails(db: Db, orgId: string, employeeId: string): Promise<Details> {
  const emp = await db.employee.findFirst({
    where: { id: employeeId, orgId },
    select: { firstName: true, lastName: true, dateOfBirth: true, maritalStatus: true },
  })
  if (!emp) throw new UserError("Employee not found")
  const rows = (name: ListName) => listRows(db, orgId, employeeId, name)
  return {
    fields: {
      ...Object.fromEntries(Object.entries(emp).map(([k, v]) => [k, toInput(v)])),
      ...(await profileValues(db, orgId, employeeId, REQUEST_FIELDS.map((f) => f.key).filter((k) => !CORE.includes(k)))),
    },
    lists: { workExperience: await rows("workExperience"), education: await rows("education"), dependents: await rows("dependents") },
  }
}

// Tolerates a stored value without one of its parts, so one odd row cannot break the whole list
const read = (json: Prisma.JsonValue): Changes => {
  const c = (json ?? {}) as Partial<Changes>
  return { fields: c.fields ?? {}, lists: c.lists ?? {} }
}

export async function waitingRequest(db: Db, orgId: string, employeeId: string) {
  const r = await db.profileChangeRequest.findFirst({ where: { orgId, openFor: employeeId }, select: { id: true, changes: true, payment: true, fields: true } })
  return r && { id: r.id, changes: read(r.changes), payment: r.payment, labels: labelsOf(r.fields) }
}

const DONE = { openFor: null, changes: {}, payment: null }
const NOTHING: Changes = { fields: {}, lists: {} }

/**
 * Saves what an employee asks for, inside the caller's transaction. Returns the labels when a new
 * request was made, so HR can be told once, and null when there was nothing new to send.
 */
export async function sendRequest(tx: Db, actor: Actor, employeeId: string, sent: SentChanges) {
  const waiting = await waitingRequest(tx, actor.orgId, employeeId)
  const built = buildChanges(await currentDetails(tx, actor.orgId, employeeId), waiting?.changes ?? null, sent)
  if (!built.ok) throw new UserError(built.message)
  const changes = built.value ?? NOTHING

  // Bank and ID details are kept apart from the rest, because they must be encrypted here too
  const { orgId } = actor
  const askedBefore = openPayment("request", orgId, employeeId, waiting?.payment)
  const asked = { ...askedBefore, ...sent.payment }
  const pay = Object.keys(asked).length ? paymentChanges(await readPayment(tx, orgId, employeeId), asked) : { ok: true as const, value: {} }
  if (!pay.ok) throw new UserError(pay.message)

  const fields = [...changedKeys(changes), ...Object.keys(pay.value)]
  if (!fields.length) {
    if (!waiting) return null
    await withdraw(tx, actor, employeeId) // everything was put back
    return { changed: true, isNew: false, labels: [] }
  }

  const data = {
    fields,
    changes: changes as unknown as Prisma.InputJsonValue,
    payment: Object.keys(pay.value).length ? sealPayment("request", orgId, employeeId, pay.value) : null,
  }
  if (waiting) {
    if (sameJson(waiting.changes, changes) && sameJson(askedBefore, pay.value)) return null
    const r = await tx.profileChangeRequest.updateMany({ where: { id: waiting.id, status: "PENDING" }, data })
    if (!r.count) throw new UserError("HR has just handled your earlier request. Reload the page and try again.")
  } else {
    await tx.profileChangeRequest.create({ data: { orgId: actor.orgId, employeeId, openFor: employeeId, ...data } })
  }
  await log(tx, actor, "profileRequestSent", employeeId, fields)
  return { changed: true, isNew: !waiting, labels: labelsOf(fields) }
}

// PostgreSQL stores object keys in its own order
const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v
const sameJson = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))

// Which details, never their values
const log = (tx: Db, actor: Actor, action: keyof typeof AUDIT_ACTIONS, employeeId: string, details: string[]) =>
  audit(tx, actor, { action: AUDIT_ACTIONS[action], entity: "employee", entityId: employeeId, after: { details } })

export async function withdraw(tx: Db, actor: Actor, employeeId: string) {
  const r = await tx.profileChangeRequest.findFirst({ where: { orgId: actor.orgId, openFor: employeeId }, select: { id: true, fields: true } })
  const done = r && (await tx.profileChangeRequest.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status: "WITHDRAWN", ...DONE } }))
  if (!r || !done?.count) throw new UserError("This request was already handled")
  await log(tx, actor, "profileRequestWithdrawn", employeeId, r.fields)
}

/**
 * Approves or rejects. version is the one the reviewer was looking at: when the employee changed
 * the request in the meantime it is refused, so nobody approves something they have not seen.
 */
export async function decide(tx: Db, actor: Actor, id: string, version: string, decision: { approve: true } | { approve: false; reason: string }) {
  const r = await tx.profileChangeRequest.findFirst({
    where: { id, orgId: actor.orgId, status: "PENDING" },
    select: { employeeId: true, fields: true, changes: true, payment: true, updatedAt: true, employee: { select: { userId: true } } },
  })
  if (!r) throw new UserError("This request was already handled")
  if (r.employeeId === actor.employeeId) throw new UserError("You cannot decide on your own request")
  if (r.updatedAt.toISOString() !== version) throw new UserError("The employee has changed this request. Reload the page and look at it again.")

  // Claim it first: of two reviewers at the same moment only one goes on
  const claimed = await tx.profileChangeRequest.updateMany({
    where: { id, status: "PENDING", updatedAt: r.updatedAt },
    data: {
      status: decision.approve ? "APPROVED" : "REJECTED",
      reason: decision.approve ? null : decision.reason,
      reviewedById: actor.userId,
      reviewedAt: new Date(),
      ...DONE,
    },
  })
  if (!claimed.count) throw new UserError("This request was already handled")

  if (decision.approve) {
    const { fields, lists } = read(r.changes)
    const core = CORE.filter((k) => k in fields)
    if (core.length) {
      const emp = await tx.employee.update({
        where: { id: r.employeeId },
        data: Object.fromEntries(core.map((k) => [k, k === "dateOfBirth" && fields[k] ? new Date(`${fields[k]}T00:00:00Z`) : fields[k] || null])) as Prisma.EmployeeUncheckedUpdateInput,
      })
      if ("firstName" in fields || "lastName" in fields)
        await tx.user.update({ where: { id: r.employee.userId }, data: { name: `${emp.firstName} ${emp.lastName}` } })
    }
    const profile = Object.fromEntries(Object.entries(fields).filter(([k]) => !CORE.includes(k)))
    await saveDetails(tx, actor.orgId, r.employeeId, { profile, lists }, "hr")
    await savePayment(tx, actor.orgId, r.employeeId, openPayment("request", actor.orgId, r.employeeId, r.payment))
  }
  await log(tx, actor, decision.approve ? "profileRequestApproved" : "profileRequestRejected", r.employeeId, r.fields)
  return { employeeId: r.employeeId, labels: labelsOf(r.fields) }
}

export type ProfileRequestRow = {
  id: string
  version: string
  employeeId: string
  name: string
  code: string
  image: string | null
  sentOn: string
  mine: boolean
  lines: ChangeLine[]
  paymentLines: ChangeLine[] // last 4 only
}

const open = (orgId: string) => ({ orgId, status: "PENDING" as const, employee: { status: { not: "SEPARATED" as const } } })
export const countProfileRequests = (orgId: string) => unscopedPrisma.profileChangeRequest.count({ where: open(orgId) })

/** The waiting requests for HR, with old and new values. Call only for PROFILE_REVIEWERS. */
export async function profileRequestRows(actor: Actor): Promise<ProfileRequestRow[]> {
  if (!PROFILE_REVIEWERS.includes(actor.role)) return []
  const rows = await unscopedPrisma.profileChangeRequest.findMany({
    where: open(actor.orgId),
    orderBy: { createdAt: "asc" },
    take: PROFILE_REQUEST_LIMIT,
    include: { employee: { select: { firstName: true, lastName: true, employeeCode: true, user: { select: { image: true } } } } },
  })
  const show = await getDisplay()
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      version: r.updatedAt.toISOString(),
      employeeId: r.employeeId,
      name: `${r.employee.firstName} ${r.employee.lastName}`,
      code: r.employee.employeeCode,
      image: r.employee.user.image,
      sentOn: show.on(r.updatedAt, SHORT_DATE),
      mine: r.employeeId === actor.employeeId,
      lines: describeChanges(await currentDetails(unscopedPrisma, actor.orgId, r.employeeId), read(r.changes), (d) => show.day(d)),
      paymentLines: r.payment ? await maskedLines(actor.orgId, r.employeeId, r.payment) : [],
    }))
  )
}

// One request that cannot be opened must not break the page for all the others
async function maskedLines(orgId: string, employeeId: string, sealed: string): Promise<ChangeLine[]> {
  try {
    return describePayment(await readPayment(unscopedPrisma, orgId, employeeId), openPayment("request", orgId, employeeId, sealed))
  } catch (e) {
    if (e instanceof UserError) return [{ label: "Bank and ID details", from: "", to: e.message }]
    throw e
  }
}
