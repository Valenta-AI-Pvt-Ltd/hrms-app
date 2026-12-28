import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { isoDay } from "@/lib/dates"
import { contentTypeOf, WRONG_FILE } from "@/lib/document-types"
import { UserError } from "@/lib/employee-edit"
import { removeFile, saveFile } from "@/lib/storage"
import { everyoneUnder } from "@/lib/it-assets"
import { notifyEmployee, notifyHr } from "@/lib/notify"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { getOrgSettings } from "@/lib/settings"
import {
  canDecide, canPay, claimWithinWindow, CLAIM_WINDOW_DAYS, expenseCsvRow, requestCsvRow, round2, statusLabel, TRAVEL_ACCESS, TRAVEL_EXPENSE_HEAD, TRAVEL_REQUEST_HEAD,
  validateExpense, validateRequest, type TravelAccessRow, type TravelExpenseInput, type TravelFilters, type TravelRequestInput, type TravelStatus,
} from "@/lib/travel"
import { approverFor, canAct, loadRouting, needsNoApproval } from "@/server/approvals"
import { isHr, loadPeople, userNames, type PersonLine } from "@/server/it-assets"

/*
 * Travel and reimbursement: a person asks to travel (a travel request), and later claims what the
 * trip cost (a travel expense). Each is sent for approval to the person who approves their leave,
 * or to HR when nobody is routed. HR sees everyone, a manager their team and themselves, and an
 * employee only their own. A draft waits with the person who wrote it and is not sent to anyone.
 */

type Tx = Prisma.TransactionClient
const nameOf = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim()

export type TravelTab = "requests" | "expenses"

/** The people this person may file travel for: HR everyone, a manager their team and themselves, an employee only themselves. */
async function editable(actor: Actor): Promise<{ all: boolean; ids: Set<string> }> {
  if (isHr(actor)) return { all: true, ids: new Set() }
  if (!actor.employeeId) return { all: false, ids: new Set() }
  const people = await unscopedPrisma.employee.findMany({ where: { orgId: actor.orgId }, select: { id: true, managerId: true } })
  return { all: false, ids: new Set([actor.employeeId, ...everyoneUnder(people, actor.employeeId)]) }
}
const mayEdit = (e: { all: boolean; ids: Set<string> }, employeeId: string) => e.all || e.ids.has(employeeId)

/** The people this person may see travel for; the same set used for editing covers viewing too. */
async function visible(actor: Actor): Promise<{ all: boolean; ids: Set<string> }> {
  return editable(actor)
}

export type TravelRequestRow = {
  id: string
  person: PersonLine
  number: number | null
  code: string // "TR-7" or "Draft"
  fromCity: string
  toCity: string
  departureDate: string
  departureText: string
  returnDate: string
  returnText: string
  purpose: string
  billable: boolean
  customerName: string | null
  perDiem: string | null
  visaAgreed: boolean
  status: TravelStatus
  statusText: string
  rejectionNote: string | null
  draft: boolean
  may: boolean // may change it (edit a draft, or cancel)
  mayDecide: boolean // may approve or reject it
  added: string
  version: string
}

export type TravelExpenseRow = {
  id: string
  person: PersonLine
  number: number | null
  code: string
  requestId: string | null
  requestCode: string | null // the linked travel request's TR- code
  placeOfVisit: string
  tripStartDate: string
  tripStartText: string
  tripEndDate: string
  tripEndText: string
  purpose: string
  totalAmount: number
  parts: { tickets: number; lodging: number; incidentals: number; localConveyance: number; misc: number }
  status: TravelStatus
  statusText: string
  rejectionNote: string | null
  draft: boolean
  may: boolean
  mayDecide: boolean
  mayPay: boolean // Finance may mark it as paid
  paidText: string | null
  receipts: TravelReceipt[]
  added: string
  version: string
}

export type TravelReceipt = { id: string; name: string; contentType: string | null; size: number }

// We have no separate Finance role: a Finance admin is an HR admin or the super admin.
const isFinance = (actor: Actor) => actor.role === "SUPER_ADMIN" || actor.role === "HR_ADMIN"

const fits = (status: TravelStatus, day: string, name: string, extra: string[], f: TravelFilters) => {
  if (f.status.length && !f.status.includes(status)) return false
  if (f.from && day < f.from) return false
  if (f.to && day > f.to) return false
  if (f.q) {
    const q = f.q.toLowerCase()
    if (![name, ...extra].some((s) => s.toLowerCase().includes(q))) return false
  }
  return true
}

async function load(actor: Actor, f: TravelFilters, tab: TravelTab) {
  const { orgId } = actor
  const hr = isHr(actor)
  const [{ people }, show, may, routing, settings] = await Promise.all([
    loadPeople(actor, hr, { showing: "all", employee: "", manager: "", status: "all", company: "", department: "", location: "" }),
    getDisplay(),
    editable(actor),
    loadRouting(unscopedPrisma, orgId),
    getOrgSettings(orgId),
  ])
  const currency = settings.currency
  // A draft is private to whoever wrote it, HR included; everything sent is seen by everyone in view.
  const scope = { orgId, employeeId: { in: [...people.keys()] }, OR: [{ status: { not: "DRAFT" as TravelStatus } }, { createdById: actor.userId }] }
  // Who may approve or reject is settled the same way leave and timesheets settle it: nobody acts on
  // their own, and an HR role can act on everyone else. There is no HR bypass of that own-request rule.
  const mayDecideOn = (employeeId: string, status: TravelStatus) => canDecide(status) && canAct(routing, actor, "leave", employeeId)
  const mayChange = (employeeId: string, status: TravelStatus, createdById: string) =>
    mayEdit(may, employeeId) && (status === "DRAFT" ? createdById === actor.userId || hr : canDecide(status))

  if (tab === "requests") {
    const saved = await unscopedPrisma.travelRequest.findMany({ where: scope, orderBy: [{ departureDate: "desc" }, { id: "asc" }] })
    const by = await userNames(orgId, saved.map((r) => r.createdById))
    const rows = saved.map((r): TravelRequestRow => {
      const departureDate = isoDay(r.departureDate)
      const returnDate = isoDay(r.returnDate)
      const status = r.status as TravelStatus
      return {
        id: r.id, person: people.get(r.employeeId)!, number: r.number,
        code: r.number ? `TR-${r.number}` : "Draft",
        fromCity: r.fromCity, toCity: r.toCity,
        departureDate, departureText: show.day(departureDate), returnDate, returnText: show.day(returnDate),
        purpose: r.purpose, billable: r.billable, customerName: r.customerName, perDiem: r.perDiem, visaAgreed: r.visaAgreed,
        status, statusText: statusLabel(status, "requests"), rejectionNote: r.rejectionNote, draft: status === "DRAFT",
        may: mayChange(r.employeeId, status, r.createdById), mayDecide: mayDecideOn(r.employeeId, status),
        added: `${show.on(r.createdAt)} by ${by(r.createdById)}`, version: r.updatedAt.toISOString(),
      }
    })
    const shown = rows.filter((r) => fits(r.status, r.departureDate, r.person.name, [r.fromCity, r.toCity, r.purpose, r.customerName ?? "", r.code], f))
    return { kind: "requests" as const, rows: shown, may, currency }
  }

  const saved = await unscopedPrisma.travelExpense.findMany({ where: scope, orderBy: [{ tripStartDate: "desc" }, { id: "asc" }], include: { request: { select: { number: true } }, receipts: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, contentType: true, fileSize: true } } } })
  const by = await userNames(orgId, saved.map((e) => e.createdById))
  const rows = saved.map((e): TravelExpenseRow => {
    const tripStartDate = isoDay(e.tripStartDate)
    const tripEndDate = isoDay(e.tripEndDate)
    const status = e.status as TravelStatus
    return {
      id: e.id, person: people.get(e.employeeId)!, number: e.number,
      code: e.number ? `EXP-${e.number}` : "Draft",
      requestId: e.requestId, requestCode: e.request?.number ? `TR-${e.request.number}` : null,
      placeOfVisit: e.placeOfVisit,
      tripStartDate, tripStartText: show.day(tripStartDate), tripEndDate, tripEndText: show.day(tripEndDate),
      purpose: e.purpose, totalAmount: e.totalAmount,
      parts: { tickets: e.tickets, lodging: e.lodging, incidentals: e.incidentals, localConveyance: e.localConveyance, misc: e.misc },
      status, statusText: statusLabel(status, "expenses"), rejectionNote: e.rejectionNote, draft: status === "DRAFT",
      may: mayChange(e.employeeId, status, e.createdById), mayDecide: mayDecideOn(e.employeeId, status),
      mayPay: canPay(status) && isFinance(actor) && e.employeeId !== actor.employeeId, paidText: e.paidAt ? show.on(e.paidAt) : null,
      receipts: e.receipts.map((r) => ({ id: r.id, name: r.name, contentType: r.contentType, size: r.fileSize })),
      added: `${show.on(e.createdAt)} by ${by(e.createdById)}`, version: e.updatedAt.toISOString(),
    }
  })
  const shown = rows.filter((e) => fits(e.status, e.tripStartDate, e.person.name, [e.placeOfVisit, e.purpose, e.code, e.requestCode ?? ""], f))
  return { kind: "expenses" as const, rows: shown, may, currency }
}

const figuresOf = (rows: { status: TravelStatus }[]) => ({
  pending: rows.filter((r) => r.status === "PENDING").length,
  approved: rows.filter((r) => r.status === "APPROVED").length,
  rejected: rows.filter((r) => r.status === "REJECTED").length,
  paid: rows.filter((r) => r.status === "PAID").length,
  total: rows.length,
})

type TravelFigures = ReturnType<typeof figuresOf>
type TravelPageBase = { page: number; pages: number; total: number; figures: TravelFigures; canAdd: boolean; choices: TravelPerson[]; currency: string }
export type RequestsPage = TravelPageBase & { tab: "requests"; rows: TravelRequestRow[] }
export type ExpensesPage = TravelPageBase & { tab: "expenses"; rows: TravelExpenseRow[]; links: { id: string; employeeId: string; label: string }[] }

export function travelPage(actor: Actor, tab: "requests", f: TravelFilters): Promise<RequestsPage>
export function travelPage(actor: Actor, tab: "expenses", f: TravelFilters): Promise<ExpensesPage>
export async function travelPage(actor: Actor, tab: TravelTab, f: TravelFilters): Promise<RequestsPage | ExpensesPage> {
  const loaded = await load(actor, f, tab)
  const pages = Math.max(1, Math.ceil(loaded.rows.length / f.size))
  const page = Math.min(f.page, pages)
  const people = await choices(actor, loaded.may)
  const base = {
    page, pages, total: loaded.rows.length, figures: figuresOf(loaded.rows),
    canAdd: loaded.may.all || loaded.may.ids.size > 0, choices: people, currency: loaded.currency,
  }
  if (loaded.kind === "requests") return { ...base, tab: "requests" as const, rows: loaded.rows.slice((page - 1) * f.size, page * f.size) }
  const links = await openRequests(actor, loaded.may)
  return { ...base, tab: "expenses" as const, rows: loaded.rows.slice((page - 1) * f.size, page * f.size), links }
}

export type TravelPerson = { id: string; name: string; code: string; department: string | null }

async function choices(actor: Actor, may: { all: boolean; ids: Set<string> }): Promise<TravelPerson[]> {
  const { orgId } = actor
  const team = await unscopedPrisma.employee.findMany({
    where: { orgId, status: { not: "SEPARATED" }, ...(may.all ? {} : { id: { in: [...may.ids] } }) },
    select: { id: true, firstName: true, lastName: true, employeeCode: true, department: { select: { name: true } } },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }], take: 2000,
  })
  return team.map((e) => ({ id: e.id, name: nameOf(e), code: e.employeeCode, department: e.department?.name ?? null }))
}

/** Approved travel requests an expense can be attached to, for the people in view. */
async function openRequests(actor: Actor, may: { all: boolean; ids: Set<string> }) {
  const { orgId } = actor
  const where: Prisma.TravelRequestWhereInput = { orgId, status: "APPROVED", number: { not: null }, ...(may.all ? {} : { employeeId: { in: [...may.ids] } }) }
  const reqs = await unscopedPrisma.travelRequest.findMany({ where, select: { id: true, number: true, employeeId: true, fromCity: true, toCity: true }, orderBy: { number: "desc" }, take: 500 })
  return reqs.map((r) => ({ id: r.id, employeeId: r.employeeId, label: `TR-${r.number} · ${r.fromCity} → ${r.toCity}` }))
}

/** For the tab badge: how many rows this person can see in a tab. */
export async function travelCount(actor: Actor, tab: TravelTab): Promise<number> {
  const can = await visible(actor)
  if (!can.all && can.ids.size === 0) return 0
  const scope = { orgId: actor.orgId, ...(can.all ? {} : { employeeId: { in: [...can.ids] } }), OR: [{ status: { not: "DRAFT" as TravelStatus } }, { createdById: actor.userId }] }
  return tab === "requests" ? unscopedPrisma.travelRequest.count({ where: scope }) : unscopedPrisma.travelExpense.count({ where: scope })
}

/* ---------------- Numbering ---------------- */

async function nextRequestNumber(tx: Tx, orgId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${orgId}:travel-request`}))`
  const { _max } = await tx.travelRequest.aggregate({ where: { orgId }, _max: { number: true } })
  return (_max.number ?? 0) + 1
}
async function nextExpenseNumber(tx: Tx, orgId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${orgId}:travel-expense`}))`
  const { _max } = await tx.travelExpense.aggregate({ where: { orgId }, _max: { number: true } })
  return (_max.number ?? 0) + 1
}

/* ---------------- Requests: changes ---------------- */

export type SaveRequestInput = TravelRequestInput & { employeeId: string; draft: boolean }

/** Who should decide, and whether it is approved the moment it is sent (a Super Admin with no manager). */
async function routeFor(actor: Actor, employeeId: string) {
  const routing = await loadRouting(unscopedPrisma, actor.orgId)
  return { auto: needsNoApproval(routing, employeeId), approver: approverFor(routing, "leave", employeeId) }
}

async function tellWaiting(actor: Actor, employeeId: string, approver: string | null, title: string, body: string, link: string) {
  const notice = { orgId: actor.orgId, title, body, type: "approval", link }
  try {
    if (approver) await notifyEmployee({ ...notice, employeeId: approver })
    else await notifyHr({ ...notice, exceptUserId: actor.userId })
  } catch (e) {
    console.error("[travel] the approver was not told", e)
  }
}

export async function saveTravelRequest(actor: Actor, v: SaveRequestInput, id?: string): Promise<string> {
  const may = await editable(actor)
  let employeeId = v.employeeId
  if (id) {
    const old = await unscopedPrisma.travelRequest.findFirst({ where: { id, orgId: actor.orgId }, select: { employeeId: true, status: true, createdById: true, number: true } })
    if (!old || !mayEdit(may, old.employeeId)) throw new UserError("This travel request was not found. Reload the page.")
    // A draft is edited by its owner (or HR). Once sent, only a still-pending request can be changed, and
    // only by HR; an approved, rejected or cancelled request is never edited, so a decision is never undone.
    if (old.status !== "DRAFT") {
      if (old.status !== "PENDING") throw new UserError("This request can no longer be changed.")
      if (!isHr(actor)) throw new UserError("A sent request can no longer be changed. Cancel it instead.")
    }
    if (old.status === "DRAFT" && old.createdById !== actor.userId && !may.all) throw new UserError("This draft belongs to someone else.")
    employeeId = old.employeeId // the person of a request stays
  }
  if (!mayEdit(may, employeeId)) throw new UserError(isHr(actor) ? "Choose the employee from the list" : "You can file travel only for yourself or your team")
  const checked = validateRequest(v)
  if ("problem" in checked) throw new UserError(checked.problem)

  const data = {
    fromCity: v.fromCity.trim(), toCity: v.toCity.trim(),
    departureDate: new Date(v.departureDate), returnDate: new Date(v.returnDate),
    purpose: v.purpose.trim(), billable: v.billable, customerName: v.billable ? (v.customerName?.trim() ?? null) : null,
    perDiem: v.perDiem && v.perDiem !== "None" ? v.perDiem : null, visaAgreed: v.visaAgreed,
  }

  const { auto, approver } = v.draft ? { auto: false, approver: null } : await routeFor(actor, employeeId)
  const status: TravelStatus = v.draft ? "DRAFT" : auto ? "APPROVED" : "PENDING"

  const saved = await unscopedPrisma.$transaction(async (tx) => {
    const number = v.draft ? null : (id ? (await tx.travelRequest.findUnique({ where: { id }, select: { number: true } }))?.number ?? (await nextRequestNumber(tx, actor.orgId)) : await nextRequestNumber(tx, actor.orgId))
    const row = id
      ? await tx.travelRequest.update({ where: { id }, data: { ...data, status, number, approverId: auto ? actor.userId : null, approvedAt: auto ? new Date() : null, rejectionNote: null } })
      : await tx.travelRequest.create({ data: { ...data, orgId: actor.orgId, employeeId, createdById: actor.userId, status, number, approverId: auto ? actor.userId : null, approvedAt: auto ? new Date() : null } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.travelSaved, entity: "travel_request", entityId: row.id, after: { employee: employeeId, status, ...data } })
    return row
  })

  if (status === "PENDING") {
    const show = await getDisplay()
    const person = await personName(actor.orgId, employeeId)
    await tellWaiting(actor, employeeId, approver, "Travel request to approve", `${person} asked to travel to ${data.toCity} from ${show.day(v.departureDate)} (TR-${saved.number})`, `/${actor.orgSlug}/travel`)
  }
  if (status === "APPROVED" && employeeId !== actor.employeeId) await tellEmployee(actor, employeeId, "requests", "Your travel request was approved", `TR-${saved.number} · ${data.toCity}`)
  return v.draft ? "Draft saved. It is not sent until you submit it." : status === "APPROVED" ? `Travel request TR-${saved.number} approved.` : `Travel request TR-${saved.number} sent for approval.`
}

/* ---------------- Expenses: changes ---------------- */

export type SaveExpenseInput = TravelExpenseInput & { employeeId: string; requestId: string | null; draft: boolean }

export async function saveTravelExpense(actor: Actor, v: SaveExpenseInput, id?: string): Promise<{ id: string; message: string }> {
  const may = await editable(actor)
  let employeeId = v.employeeId
  if (id) {
    const old = await unscopedPrisma.travelExpense.findFirst({ where: { id, orgId: actor.orgId }, select: { employeeId: true, status: true, createdById: true } })
    if (!old || !mayEdit(may, old.employeeId)) throw new UserError("This travel expense was not found. Reload the page.")
    // The same rule as a request: a draft by its owner or HR; once sent, only a pending claim, and only HR.
    if (old.status !== "DRAFT") {
      if (old.status !== "PENDING") throw new UserError("This claim can no longer be changed.")
      if (!isHr(actor)) throw new UserError("A sent expense can no longer be changed. Cancel it instead.")
    }
    if (old.status === "DRAFT" && old.createdById !== actor.userId && !may.all) throw new UserError("This draft belongs to someone else.")
    employeeId = old.employeeId
  }
  if (!mayEdit(may, employeeId)) throw new UserError(isHr(actor) ? "Choose the employee from the list" : "You can file travel only for yourself or your team")
  const checked = validateExpense(v)
  if ("problem" in checked) throw new UserError(checked.problem)

  // A claim must be sent within the window of the trip ending; a draft can be kept open longer.
  if (!v.draft && !claimWithinWindow(v.tripEndDate, isoDay(new Date())))
    throw new UserError(`A claim must be sent within ${CLAIM_WINDOW_DAYS} days of the trip ending.`)

  // A linked request must belong to the same person and be approved, cover the trip dates, and not
  // already be claimed on another live expense, so one approved trip cannot be claimed many times.
  let requestId: string | null = null
  if (v.requestId) {
    const req = await unscopedPrisma.travelRequest.findFirst({ where: { id: v.requestId, orgId: actor.orgId, employeeId, status: "APPROVED" }, select: { id: true, departureDate: true, returnDate: true } })
    if (!req) throw new UserError("Choose an approved travel request from the list, for the same person")
    const tripStart = new Date(v.tripStartDate)
    const tripEnd = new Date(v.tripEndDate)
    if (tripStart < req.departureDate || tripEnd > req.returnDate)
      throw new UserError("The trip dates must fall within the linked travel request’s dates.")
    const other = await unscopedPrisma.travelExpense.findFirst({
      where: { orgId: actor.orgId, requestId: req.id, status: { notIn: ["CANCELLED", "REJECTED"] as TravelStatus[] }, ...(id ? { id: { not: id } } : {}) },
      select: { number: true },
    })
    if (other) throw new UserError("This travel request is already claimed on another expense.")
    requestId = req.id
  }

  const data = {
    requestId, placeOfVisit: v.placeOfVisit.trim(), tripStartDate: new Date(v.tripStartDate), tripEndDate: new Date(v.tripEndDate),
    purpose: v.purpose.trim(), totalAmount: round2(v.totalAmount),
    tickets: round2(v.tickets ?? 0), lodging: round2(v.lodging ?? 0), incidentals: round2(v.incidentals ?? 0),
    localConveyance: round2(v.localConveyance ?? 0), misc: round2(v.misc ?? 0),
  }

  const { auto, approver } = v.draft ? { auto: false, approver: null } : await routeFor(actor, employeeId)
  const status: TravelStatus = v.draft ? "DRAFT" : auto ? "APPROVED" : "PENDING"

  const saved = await unscopedPrisma.$transaction(async (tx) => {
    const number = v.draft ? null : (id ? (await tx.travelExpense.findUnique({ where: { id }, select: { number: true } }))?.number ?? (await nextExpenseNumber(tx, actor.orgId)) : await nextExpenseNumber(tx, actor.orgId))
    const row = id
      ? await tx.travelExpense.update({ where: { id }, data: { ...data, status, number, approverId: auto ? actor.userId : null, approvedAt: auto ? new Date() : null, rejectionNote: null } })
      : await tx.travelExpense.create({ data: { ...data, orgId: actor.orgId, employeeId, createdById: actor.userId, status, number, approverId: auto ? actor.userId : null, approvedAt: auto ? new Date() : null } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.travelSaved, entity: "travel_expense", entityId: row.id, after: { employee: employeeId, status, total: data.totalAmount } })
    return row
  })

  if (status === "PENDING") {
    const person = await personName(actor.orgId, employeeId)
    await tellWaiting(actor, employeeId, approver, "Travel expense to approve", `${person} claimed ${data.totalAmount} for ${data.placeOfVisit} (EXP-${saved.number})`, `/${actor.orgSlug}/travel/expenses`)
  }
  if (status === "APPROVED" && employeeId !== actor.employeeId) await tellEmployee(actor, employeeId, "expenses", "Your travel expense was approved", `EXP-${saved.number} · ${data.placeOfVisit}`)
  const message = v.draft ? "Draft saved. It is not sent until you submit it." : status === "APPROVED" ? `Travel expense EXP-${saved.number} approved.` : `Travel expense EXP-${saved.number} sent for approval.`
  return { id: saved.id, message }
}

/* ---------------- Expense receipts ---------------- */

const MAX_RECEIPTS = 20

/**
 * Load an expense and check the actor may change its receipts: in their edit scope, and still a draft.
 * Once a claim is sent its receipts are what the approver decides on, so nobody can change them.
 * (The form saves a draft, uploads the receipts, then sends it.)
 */
async function expenseForReceipt(actor: Actor, expenseId: string) {
  const may = await editable(actor)
  const e = await unscopedPrisma.travelExpense.findFirst({ where: { id: expenseId, orgId: actor.orgId }, select: { id: true, employeeId: true, status: true, createdById: true } })
  if (!e || !mayEdit(may, e.employeeId)) throw new UserError("This travel expense was not found. Reload the page.")
  const status = e.status as TravelStatus
  if (status !== "DRAFT") throw new UserError("Receipts can be changed only while the claim is a draft. Once it is sent, they stay as they were sent.")
  if (status === "DRAFT" && e.createdById !== actor.userId && !may.all) throw new UserError("This draft belongs to someone else.")
  return e
}

/** Attach one receipt (image or PDF) to a draft expense. */
export async function addTravelReceipt(actor: Actor, expenseId: string, file: { name: string; data: Uint8Array; contentType: string }): Promise<{ id: string }> {
  const e = await expenseForReceipt(actor, expenseId)
  if (!file.data.length) throw new UserError("Choose a file")
  // Decide the type from the name AND the bytes, and refuse anything that is not an allowed document.
  const contentType = contentTypeOf(file.name, file.data)
  if (!contentType) throw new UserError(WRONG_FILE)
  if (await unscopedPrisma.travelReceipt.count({ where: { expenseId: e.id } }) >= MAX_RECEIPTS) throw new UserError(`A claim can have at most ${MAX_RECEIPTS} receipts`)
  const key = `travel/${e.id}/receipt-${Date.now()}-${file.name.replace(/[^\w.-]/g, "_").slice(0, 80)}`
  const ref = await saveFile(key, file.data, contentType)
  const saved = await unscopedPrisma.travelReceipt.create({ data: { orgId: actor.orgId, expenseId: e.id, name: file.name.slice(0, 200), fileUrl: ref, contentType, fileSize: file.data.length, createdById: actor.userId }, select: { id: true } })
  return { id: saved.id }
}

/** Remove one receipt from a draft expense, and its file from storage. */
export async function removeTravelReceipt(actor: Actor, receiptId: string): Promise<string> {
  const r = await unscopedPrisma.travelReceipt.findFirst({ where: { id: receiptId, orgId: actor.orgId }, select: { id: true, expenseId: true, fileUrl: true } })
  if (!r) throw new UserError("This receipt was already removed.")
  await expenseForReceipt(actor, r.expenseId)
  await unscopedPrisma.travelReceipt.delete({ where: { id: r.id } })
  await dropFiles([r.fileUrl])
  return "Receipt removed"
}

// Files are removed after the rows, so a failure here only leaves an orphan file, never a broken receipt
async function dropFiles(refs: string[]) {
  for (const ref of refs) await removeFile(ref).catch((e) => console.error("[travel receipt] file not removed", e))
}

/** Open one receipt for anyone who can see the expense (the owner, their chain, HR/Finance). */
export async function travelReceiptRef(actor: Actor, receiptId: string): Promise<{ fileUrl: string; contentType: string | null; name: string }> {
  const can = await visible(actor)
  const r = await unscopedPrisma.travelReceipt.findFirst({ where: { id: receiptId, orgId: actor.orgId }, include: { expense: { select: { employeeId: true, status: true, createdById: true } } } })
  if (!r) throw new UserError("Receipt not found")
  const e = r.expense
  // A draft is seen by whoever may edit it: its creator, and HR (who can add receipts to it)
  const seen = (can.all || can.ids.has(e.employeeId)) && (e.status !== "DRAFT" || e.createdById === actor.userId || can.all)
  if (!seen) throw new UserError("You cannot open this receipt")
  return { fileUrl: r.fileUrl, contentType: r.contentType, name: r.name }
}

/* ---------------- Decide and remove ---------------- */

export type Decision = "approve" | "reject" | "cancel"

async function decide(actor: Actor, tab: TravelTab, id: string, decision: Decision, note: string): Promise<string> {
  const routing = await loadRouting(unscopedPrisma, actor.orgId)
  const out = await unscopedPrisma.$transaction(async (tx) => {
    const row = tab === "requests"
      ? await tx.travelRequest.findFirst({ where: { id, orgId: actor.orgId }, select: { employeeId: true, status: true, number: true, createdById: true } })
      : await tx.travelExpense.findFirst({ where: { id, orgId: actor.orgId }, select: { employeeId: true, status: true, number: true, createdById: true } })
    if (!row) throw new UserError("This was already removed. Reload the page.")
    const status = row.status as TravelStatus
    const isOwner = row.employeeId === actor.employeeId || row.createdById === actor.userId
    if (decision === "cancel") {
      if (status !== "PENDING" && status !== "DRAFT") throw new UserError("Only a draft or a waiting request can be cancelled.")
      if (!isOwner && !isHr(actor)) throw new UserError("You cannot cancel this.")
      // A draft was never sent and has no number, so cancelling one deletes it rather than leaving a
      // numberless "cancelled" row that everyone would then see and export.
      if (status === "DRAFT") {
        if (tab === "requests") await tx.travelRequest.delete({ where: { id } })
        else await tx.travelExpense.delete({ where: { id } })
        await audit(tx, actor, { action: AUDIT_ACTIONS.travelRemoved, entity: tab === "requests" ? "travel_request" : "travel_expense", entityId: id, before: { employee: row.employeeId } })
        return { employeeId: row.employeeId, number: row.number, next: "CANCELLED" as TravelStatus, removed: true }
      }
    } else {
      if (!canDecide(status)) throw new UserError("This request is not waiting for a decision.")
      // Decided the same way leave and timesheets are: nobody acts on their own request, HR on everyone else.
      if (!canAct(routing, actor, "leave", row.employeeId)) throw new UserError("You cannot decide this request.")
    }
    const next: TravelStatus = decision === "approve" ? "APPROVED" : decision === "reject" ? "REJECTED" : "CANCELLED"
    const data = {
      status: next,
      approverId: decision === "cancel" ? null : actor.userId,
      approvedAt: decision === "approve" ? new Date() : null,
      rejectionNote: decision === "reject" ? note.trim().slice(0, 500) || null : null,
    }
    if (tab === "requests") await tx.travelRequest.update({ where: { id }, data })
    else await tx.travelExpense.update({ where: { id }, data })
    await audit(tx, actor, { action: AUDIT_ACTIONS.travelDecided, entity: tab === "requests" ? "travel_request" : "travel_expense", entityId: id, after: { decision, from: status } })
    return { employeeId: row.employeeId, number: row.number, next, removed: false }
  })

  if (out.removed) return "Draft removed."
  const label = tab === "requests" ? `TR-${out.number}` : `EXP-${out.number}`
  if (decision !== "cancel" && out.employeeId !== actor.employeeId) {
    const title = decision === "approve" ? `Your ${tab === "requests" ? "travel request" : "travel expense"} was approved` : `Your ${tab === "requests" ? "travel request" : "travel expense"} was rejected`
    await tellEmployee(actor, out.employeeId, tab, title, decision === "reject" && note.trim() ? `${label}: ${note.trim()}` : label)
  }
  return decision === "approve" ? `${label} approved.` : decision === "reject" ? `${label} rejected.` : `${label} cancelled.`
}

export const decideTravelRequest = (actor: Actor, id: string, decision: Decision, note: string) => decide(actor, "requests", id, decision, note)
export const decideTravelExpense = (actor: Actor, id: string, decision: Decision, note: string) => decide(actor, "expenses", id, decision, note)

/** Finance marks an approved expense claim as paid, which closes the trip's reimbursement. */
export async function markPaidExpense(actor: Actor, id: string): Promise<string> {
  if (!isFinance(actor)) throw new UserError("Only a Finance admin can mark a claim as paid")
  const out = await unscopedPrisma.$transaction(async (tx) => {
    const row = await tx.travelExpense.findFirst({ where: { id, orgId: actor.orgId }, select: { employeeId: true, status: true, number: true } })
    if (!row) throw new UserError("This claim was already removed. Reload the page.")
    // Nobody pays their own claim, even a Finance admin: another Finance admin must.
    if (row.employeeId === actor.employeeId) throw new UserError("You cannot pay your own claim. Another Finance admin must.")
    if (!canPay(row.status as TravelStatus)) throw new UserError("Only an approved claim can be marked as paid.")
    await tx.travelExpense.update({ where: { id }, data: { status: "PAID", paidById: actor.userId, paidAt: new Date() } })
    await audit(tx, actor, { action: AUDIT_ACTIONS.travelDecided, entity: "travel_expense", entityId: id, after: { decision: "paid" } })
    return row
  })
  const label = `EXP-${out.number}`
  if (out.employeeId !== actor.employeeId) await tellEmployee(actor, out.employeeId, "expenses", "Your travel expense was paid", `${label} has been reimbursed.`)
  return `${label} marked as paid.`
}

/* ---------------- Permissions ---------------- */

/** The permissions table, with any saved overrides applied over the defaults. */
export async function getTravelAccess(actor: Actor): Promise<TravelAccessRow[]> {
  if (!isHr(actor)) throw new UserError("Only HR can see this")
  const saved = await unscopedPrisma.travelAccess.findUnique({ where: { orgId: actor.orgId } })
  const overrides = (saved?.policy as Record<string, Record<string, boolean>> | undefined) ?? {}
  return TRAVEL_ACCESS.map((row) => ({
    ...row,
    cells: Object.fromEntries(Object.entries(row.cells).map(([role, c]) => [role, { ...c, on: overrides[row.action]?.[role] ?? c.on }])) as TravelAccessRow["cells"],
  }))
}

/** Hard-removes a draft only; sent records are cancelled, never deleted, so the trail stays. */
async function remove(actor: Actor, tab: TravelTab, id: string): Promise<string> {
  const may = await editable(actor)
  const gone: string[] = [] // receipt files of a removed draft
  await unscopedPrisma.$transaction(async (tx) => {
    const row = tab === "requests"
      ? await tx.travelRequest.findFirst({ where: { id, orgId: actor.orgId }, select: { employeeId: true, status: true, createdById: true } })
      : await tx.travelExpense.findFirst({ where: { id, orgId: actor.orgId }, select: { employeeId: true, status: true, createdById: true } })
    if (!row || !mayEdit(may, row.employeeId)) throw new UserError("This was already removed.")
    if (row.status !== "DRAFT") throw new UserError("Only a draft can be removed. Cancel a sent request instead.")
    if (row.createdById !== actor.userId && !may.all) throw new UserError("This draft belongs to someone else.")
    if (tab === "requests") await tx.travelRequest.delete({ where: { id } })
    else {
      const files = await tx.travelReceipt.findMany({ where: { expenseId: id }, select: { fileUrl: true } })
      await tx.travelExpense.delete({ where: { id } })
      gone.push(...files.map((f) => f.fileUrl))
    }
    await audit(tx, actor, { action: AUDIT_ACTIONS.travelRemoved, entity: tab === "requests" ? "travel_request" : "travel_expense", entityId: id, before: { employee: row.employeeId } })
  })
  await dropFiles(gone)
  return "Draft removed"
}

export const removeTravelRequest = (actor: Actor, id: string) => remove(actor, "requests", id)
export const removeTravelExpense = (actor: Actor, id: string) => remove(actor, "expenses", id)

/* ---------------- Export ---------------- */

export async function travelExport(actor: Actor, tab: TravelTab, f: TravelFilters) {
  const loaded = await load(actor, f, tab)
  if (loaded.kind === "requests") {
    const rows = loaded.rows.map((r) => requestCsvRow({
      number: r.number, name: r.person.name, fromCity: r.fromCity, toCity: r.toCity,
      departureDate: r.departureDate, returnDate: r.returnDate, purpose: r.purpose,
      billable: r.billable, customerName: r.customerName, perDiem: r.perDiem, status: r.status, rejectionNote: r.rejectionNote,
    }))
    return { head: TRAVEL_REQUEST_HEAD, rows }
  }
  const rows = loaded.rows.map((e) => expenseCsvRow({
    number: e.number, name: e.person.name, placeOfVisit: e.placeOfVisit, tripStartDate: e.tripStartDate, tripEndDate: e.tripEndDate,
    purpose: e.purpose, tickets: e.parts.tickets, lodging: e.parts.lodging, incidentals: e.parts.incidentals,
    localConveyance: e.parts.localConveyance, misc: e.parts.misc, totalAmount: e.totalAmount, status: e.status,
    currency: loaded.currency, requestCode: e.requestCode, paidText: e.paidText, rejectionNote: e.rejectionNote,
  }))
  return { head: TRAVEL_EXPENSE_HEAD, rows }
}

/* ---------------- Small helpers ---------------- */

async function personName(orgId: string, employeeId: string): Promise<string> {
  const p = await unscopedPrisma.employee.findFirst({ where: { id: employeeId, orgId }, select: { firstName: true, lastName: true, displayName: true } })
  return p ? (p.displayName ?? nameOf(p)) : "Someone"
}

async function tellEmployee(actor: Actor, employeeId: string, tab: TravelTab, title: string, body: string) {
  const link = `/${actor.orgSlug}/travel${tab === "expenses" ? "/expenses" : ""}`
  await notifyEmployee({ orgId: actor.orgId, employeeId, title, body, type: "approval", link })
    .catch((e) => console.error("[travel] the person was not told", e))
}
