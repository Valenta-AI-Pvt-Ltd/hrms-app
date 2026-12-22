import "server-only"
import { randomUUID } from "crypto"
import type { HrRequest } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { cleanFileName, contentTypeOf, WRONG_FILE } from "@/lib/document-types"
import { UserError } from "@/lib/employee-edit"
import {
  dayIn, FILE_TOO_LARGE, fitsFilters, maySeeRequest, MAX_FILE_BYTES, momentOf, ratingGroup, STATUS, STATUSES,
  type RequestFilters, type RequestStatus,
} from "@/lib/hr-desk"
import { inView } from "@/lib/it-assets"
import { notifyEmployee, notifyHr } from "@/lib/notify"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { openFile, saveFile } from "@/lib/storage"
import { seesAllClearances } from "@/server/clearance-signers"
import { discard } from "@/server/documents"
import { isHr, loadPeople, userNames, type PersonLine } from "@/server/it-assets"
import { isAbove } from "@/server/reporting-line"

const CHANGED = "This request was just changed. Reload the page."

/* ---------------- The list ---------------- */

export type RequestRow = {
  id: string
  person: PersonLine
  own: boolean
  raisedBy: string | null // only when somebody else raised it
  raised: { day: string; time: string }
  added: { day: string; time: string }
  description: string
  category: string
  priority: string | null
  file: string | null
  status: RequestStatus
  respondedBy: string | null
  resolution: string | null
  rating: number | null
  proposedSolution: string | null
  isPrivate: boolean
  seen: string // the version, so an answer never overwrites a change nobody saw
}

/** Every request this person may see with these filters, newest first. */
export async function findRequests(actor: Actor, f: RequestFilters) {
  const { orgId } = actor
  const hr = isHr(actor)
  const [{ people, lists }, show] = await Promise.all([loadPeople(actor, hr, { ...f, status: "all" }), getDisplay()])
  const requests = await unscopedPrisma.hrRequest.findMany({
    // A private request of somebody in the team is left out here, so it is not in the counts either
    where: { orgId, employeeId: { in: [...people.keys()] }, ...(hr ? {} : { OR: [{ isPrivate: false }, { employeeId: actor.employeeId ?? "" }] }) },
    orderBy: [{ raisedAt: "desc" }, { createdAt: "desc" }],
  })
  const by = await userNames(orgId, requests.flatMap((r) => [r.createdById, r.respondedById]))
  const owners = new Map(
    (await unscopedPrisma.employee.findMany({ where: { orgId, id: { in: [...new Set(requests.map((r) => r.employeeId))] } }, select: { id: true, userId: true } })).map((e) => [e.id, e.userId])
  )
  const moment = (d: Date) => ({ day: show.on(d), time: show.time(d) })
  const toRow = (r: HrRequest): RequestRow => ({
    id: r.id,
    person: people.get(r.employeeId)!,
    own: r.employeeId === actor.employeeId,
    raisedBy: r.createdById === owners.get(r.employeeId) ? null : by(r.createdById),
    raised: moment(r.raisedAt),
    added: moment(r.createdAt),
    description: r.description,
    category: r.category,
    priority: r.priority,
    file: r.fileName,
    status: r.status,
    respondedBy: r.respondedById && by(r.respondedById),
    resolution: r.resolution,
    rating: r.rating,
    proposedSolution: r.proposedSolution,
    isPrivate: r.isPrivate,
    seen: r.updatedAt.toISOString(),
  })
  const all = requests.map(toRow)
  const found = all.filter((row, i) => {
    const r = requests[i]
    return fitsFilters({ ...row, raisedDay: dayIn(show.timeZone, r.raisedAt), addedDay: dayIn(show.timeZone, r.createdAt), respondedById: r.respondedById }, f)
  })
  const answeredBy = [...new Map(requests.flatMap((r) => (r.respondedById ? [[r.respondedById, by(r.respondedById)] as const] : [])))]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return { all, found, rows: f.status.length ? found.filter((r) => f.status.includes(r.status)) : found, lists: { ...lists, answeredBy } }
}

/** `open`: a request from a notice, shown even when it is not on this page of the list. */
export async function requestsPage(actor: Actor, f: RequestFilters, open?: string) {
  const { all, found, rows, lists } = await findRequests(actor, f)
  const count = (s: RequestStatus) => found.filter((r) => r.status === s).length
  const pages = Math.max(1, Math.ceil(rows.length / f.size))
  const page = Math.min(f.page, pages)
  return {
    lists,
    rows: rows.slice((page - 1) * f.size, page * f.size),
    opened: (open && all.find((r) => r.id === open)) || null,
    total: rows.length,
    page,
    pages,
    counts: { all: found.length, ...(Object.fromEntries(STATUSES.map((s) => [s, count(s)])) as Record<RequestStatus, number>) },
    high: found.filter((r) => r.priority === "High").length,
  }
}

/** How many requests, clearances and checklists this person can see, for the tabs. */
export async function deskCounts(actor: Actor): Promise<{ requests: number; clearance: number; onboarding: number }> {
  const { orgId, employeeId } = actor
  const hr = isHr(actor)
  const people = hr ? [] : await unscopedPrisma.employee.findMany({ where: { orgId }, select: { id: true, managerId: true } })
  const mine = hr ? {} : { employeeId: { in: [...inView("team_me", employeeId, people)!] } }
  const [requests, clearance, onboarding] = await Promise.all([
    unscopedPrisma.hrRequest.count({ where: { orgId, ...mine, ...(hr ? {} : { OR: [{ isPrivate: false }, { employeeId: employeeId ?? "" }] }) } }),
    seesAllClearances(actor).then((all) => unscopedPrisma.clearance.count({ where: { orgId, ...(all ? {} : mine) } })),
    unscopedPrisma.onboardingChecklist.count({ where: { orgId, ...mine } }),
  ])
  return { requests, clearance, onboarding }
}

/** Name of the manager and whether there is a record, for the form. */
export async function myLine(actor: Actor) {
  if (!actor.employeeId) return null
  const e = await unscopedPrisma.employee.findFirst({
    where: { id: actor.employeeId, orgId: actor.orgId },
    select: { id: true, firstName: true, lastName: true, employeeCode: true, manager: { select: { firstName: true, lastName: true } } },
  })
  const name = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim()
  return e && { id: e.id, name: name(e), code: e.employeeCode, manager: e.manager && name(e.manager) }
}
export type MyLine = Awaited<ReturnType<typeof myLine>>

export const exportRows = (rows: RequestRow[]) =>
  rows.map((r) => [
    r.person.name, r.person.code, `${r.raised.day} ${r.raised.time}`, r.description, `${r.added.day} ${r.added.time}`, r.category, r.priority ?? "Not set", r.file ?? "",
    STATUS[r.status], r.respondedBy ?? "", r.resolution ?? "", ratingGroup(r.rating) === "none" ? "Not rated" : r.rating, r.proposedSolution ?? "", r.isPrivate ? "Yes" : "No",
  ])
export const EXPORT_HEAD = [
  "Employee", "Employee ID", "Raised on", "Description", "Added time", "HR category", "Priority", "Attachment",
  "Status", "HR response by", "Resolution / comments", "Experience rating", "Proposed solution", "Private to HR",
]

/* ---------------- Changes ---------------- */

export type NewRequest = { employeeId: string; raisedAt: string; category: string; description: string; proposedSolution: string; priority: string; isPrivate: boolean }

/** Raises a request: everybody for themselves, HR also for somebody else. */
export async function addRequest(actor: Actor, v: NewRequest, file: { name: string; data: Uint8Array } | null): Promise<string> {
  const { orgId, orgSlug } = actor
  const own = v.employeeId === actor.employeeId
  if (!own && !isHr(actor)) throw new UserError("You can raise a request only for yourself")
  const person = await unscopedPrisma.employee.findFirst({ where: { id: v.employeeId, orgId }, select: { firstName: true, lastName: true } })
  if (!person) throw new UserError("Choose the employee from the list")

  const now = new Date()
  const raisedAt = v.raisedAt ? momentOf(v.raisedAt, (await getDisplay()).timeZone) : now
  if (!raisedAt) throw new UserError("Enter the date and time")
  if (raisedAt > now) throw new UserError("The date and time cannot be in the future")
  if (raisedAt.getTime() < now.getTime() - 366 * 86_400_000) throw new UserError("The date cannot be more than a year ago")

  let stored = {}
  let fileUrl = ""
  if (file) {
    if (file.data.length > MAX_FILE_BYTES) throw new UserError(FILE_TOO_LARGE)
    const fileName = cleanFileName(file.name)
    const fileType = contentTypeOf(fileName, file.data)
    if (!fileType) throw new UserError(WRONG_FILE)
    // First the file, then the row: a row never points to a file that is not there
    fileUrl = await saveFile(`${orgId}/${v.employeeId}/${randomUUID()}`, file.data, fileType)
    stored = { fileUrl, fileName, fileType, fileSize: file.data.length }
  }
  let id = ""
  try {
    id = await unscopedPrisma.$transaction(async (tx) => {
      const row = await tx.hrRequest.create({
        data: {
          orgId, employeeId: v.employeeId, createdById: actor.userId, raisedAt, category: v.category, description: v.description,
          proposedSolution: v.proposedSolution || null, priority: v.priority || null, isPrivate: v.isPrivate, ...stored,
        },
      })
      // Never the text: people write private things here
      await audit(tx, actor, { action: AUDIT_ACTIONS.hrRequestRaised, entity: "hr_request", entityId: row.id, after: { employee: v.employeeId, category: v.category, private: v.isPrivate } })
      return row.id
    })
  } catch (e) {
    if (fileUrl) await discard(fileUrl)
    throw e
  }
  const name = `${person.firstName} ${person.lastName}`.trim()
  await notifyHr({ orgId, exceptUserId: actor.userId, title: "New HR request", body: `${name}: ${v.category}${v.priority ? `, ${v.priority} priority` : ""}`, type: "hrdesk", link: `/${orgSlug}/hr-desk?open=${id}` })
  if (!own) await notifyEmployee({ orgId, employeeId: v.employeeId, title: "HR raised a request for you", body: v.category, type: "hrdesk", link: `/${orgSlug}/hr-desk?open=${id}` })
  return id
}

/** HR answers. `seen` is the version HR was looking at. */
export async function answerRequest(actor: Actor, id: string, v: { status: RequestStatus; resolution: string; seen: string }) {
  const { orgId, orgSlug } = actor
  const row = await unscopedPrisma.hrRequest.findFirst({ where: { id, orgId } })
  if (!row) throw new UserError("This request was not found")
  if (row.updatedAt.toISOString() !== v.seen) throw new UserError(CHANGED)
  if (v.status === "COMPLETED" && !v.resolution) throw new UserError("Write how it was resolved before you complete it")
  const same = row.status === v.status && (row.resolution ?? "") === v.resolution
  if (same) throw new UserError("Nothing was changed")
  const answered = v.status !== "OPEN" || !!v.resolution
  await unscopedPrisma.$transaction(async (tx) => {
    const { count } = await tx.hrRequest.updateMany({
      where: { id, orgId, updatedAt: row.updatedAt },
      // A rating is about the finished answer, so it goes when the request is opened again
      data: { status: v.status, resolution: v.resolution || null, respondedById: answered ? actor.userId : null, ...(v.status !== "COMPLETED" && { rating: null }) },
    })
    if (!count) throw new UserError(CHANGED)
    await audit(tx, actor, { action: AUDIT_ACTIONS.hrRequestAnswered, entity: "hr_request", entityId: id, before: { status: row.status }, after: { status: v.status } })
  })
  if (row.employeeId !== actor.employeeId)
    await notifyEmployee({
      orgId, employeeId: row.employeeId, type: "hrdesk", link: `/${orgSlug}/hr-desk?open=${id}`,
      title: v.status === "COMPLETED" ? "HR completed your request" : "HR updated your request",
      body: `${row.category}: ${STATUS[v.status].toLowerCase()}`,
    })
}

/** The person says how it went. Only their own, and only once HR completed it. */
export async function rateRequest(actor: Actor, id: string, rating: number) {
  const { count } = await unscopedPrisma.hrRequest.updateMany({
    where: { id, orgId: actor.orgId, employeeId: actor.employeeId ?? "", status: "COMPLETED" },
    data: { rating },
  })
  if (!count) throw new UserError("You can rate your own requests after HR completed them")
}

/** The attachment, for the people who may see the request. Null: there is none for this person. */
export async function openAttachment(actor: Actor, id: string) {
  const row = await unscopedPrisma.hrRequest.findFirst({ where: { id, orgId: actor.orgId } })
  if (!row?.fileUrl) return null
  const who = { isHr: isHr(actor), isSelf: row.employeeId === actor.employeeId, isAbove: false }
  if (!maySeeRequest(who, row.isPrivate)) {
    who.isAbove = await isAbove(actor, row.employeeId)
    if (!maySeeRequest(who, row.isPrivate)) return null
  }
  const body = await openFile(row.fileUrl)
  if (!body) {
    console.error("[hr-desk] the file of request", id, "is missing")
    return null
  }
  try {
    await audit(unscopedPrisma, actor, { action: AUDIT_ACTIONS.hrRequestFileOpened, entity: "hr_request", entityId: id })
  } catch (e) {
    await body.cancel()
    throw e
  }
  return { name: row.fileName ?? "attachment", contentType: row.fileType, size: row.fileSize, body }
}
