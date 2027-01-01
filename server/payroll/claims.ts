import "server-only"
import { randomUUID } from "node:crypto"
import type { Prisma } from "@prisma/client"
import type { z } from "zod"
import { isoDay } from "@/lib/dates"
import { cleanFileName, contentTypeOf, MAX_DOCUMENT_BYTES, TOO_LARGE } from "@/lib/document-types"
import { TRAVEL_CODE } from "@/lib/payroll/claims"
import { addDays, firstDay, lastDay, monthOf } from "@/lib/payroll/dates"
import type { claimInput, decideClaimInput, sendClaimsInput } from "@/lib/payroll/inputs"
import { D, sum, text } from "@/lib/payroll/money"
import { openFile, saveFile } from "@/lib/storage"
import { notFound, PayrollError, type PayrollContext } from "@/server/payroll/guard"
import type { PayrollTx } from "@/server/payroll/db"
import { FROM_CLAIM, monthName, openMonth, takesInputs } from "@/server/payroll/months"
import { nameOf, PAID_HERE, today } from "@/server/payroll/salaries"
import { lock, newId, toDay } from "@/server/payroll/structures"

/**
 * Costs that the company pays back with the salary: claims with a bill, and approved travel claims.
 * Each one is in payroll once: the claim says that payroll has it, and the database refuses a second input
 * for it and every other payment of a travel claim.
 */
const MAX_AGE_DAYS = 365
/** Claim types are components of the kind "reimbursement" that no salary structure uses */
const TYPES = { kind: "REIMBURSEMENT", active: true, code: { not: TRAVEL_CODE }, lines: { none: {} } } satisfies Prisma.SalaryComponentWhereInput
const OPEN = ["PENDING", "APPROVED", "IN_PAYROLL", "PAID"] as const

const typesOf = async (tx: PayrollTx, orgId: string) => (await tx.salaryComponent.findMany({ where: { orgId, ...TYPES }, orderBy: { name: "asc" } })).map((c) => ({ code: c.code, name: c.name, limit: c.claimLimit && text(c.claimLimit) }))
const names = async (tx: PayrollTx, orgId: string) => new Map((await tx.salaryComponent.findMany({ where: { orgId, kind: "REIMBURSEMENT" }, select: { code: true, name: true } })).map((c) => [c.code, c.name]))
const PERSON = { employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } } } as const
type ClaimRow = Prisma.ReimbursementClaimGetPayload<{ include: typeof PERSON }>
const view = (c: ClaimRow, types: Map<string, string>) => ({
  id: c.id, kind: "CLAIM" as const, employeeId: c.employeeId, person: nameOf(c.employee), code: c.employee.employeeCode, type: types.get(c.type) ?? "Claim", spentOn: isoDay(c.spentOn), amount: text(c.amount), approved: c.approved && text(c.approved),
  note: c.note, bill: c.billName, status: c.status, reason: c.decisionNote,
})
export type ClaimView = Omit<ReturnType<typeof view>, "kind"> & { kind: "CLAIM" | "TRAVEL" }

export async function addClaimTypes({ tx, actor, log }: PayrollContext) {
  const orgId = actor.orgId, usual = [["PHONE_CLAIM", "Phone and internet"], ["LEARNING_CLAIM", "Books and courses"], ["OTHER_CLAIM", "Other work costs"]]
  const { count } = await tx.salaryComponent.createMany({ data: usual.map(([code, name]) => ({ orgId, code, name, kind: "REIMBURSEMENT" as const, wageClass: "OUTSIDE" as const, taxable: false, reducedByLop: false })), skipDuplicates: true })
  await log({ entity: "salary_component", entityId: null, after: { codes: usual.map((u) => u[0]).join(", "), added: count } })
  return { message: count ? `${count} kinds of claims added` : "These kinds are already there" }
}

// ---- The person and the manager

export async function myClaims({ tx, actor, scope, people }: PayrollContext) {
  const orgId = actor.orgId, me = actor.employeeId!, include = PERSON, types = await names(tx, orgId)
  const [mine, team, paidHere] = await Promise.all([
    tx.reimbursementClaim.findMany({ where: { orgId, employeeId: me }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 100, include }),
    scope === "TEAM" ? tx.reimbursementClaim.findMany({ where: { orgId, status: "PENDING", employeeId: { not: me }, employee: people() }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 100, include }) : (people(), []),
    tx.employee.count({ where: { id: me, orgId, ...PAID_HERE } }),
  ])
  return { today: await today(orgId), types: await typesOf(tx, orgId), paidHere: !!paidHere, manager: scope === "TEAM", mine: mine.map((c) => view(c, types)), team: team.map((c) => view(c, types)) }
}
export type MyClaims = Awaited<ReturnType<typeof myClaims>>

export async function submitClaim({ tx, actor, allow, log }: PayrollContext, d: z.infer<typeof claimInput>, bill: { name: string; data: Uint8Array }, saved: (ref: string) => void) {
  const orgId = actor.orgId, employeeId = actor.employeeId!
  await allow({ employeeId })
  await lock(tx, `claims:${employeeId}`)
  const now = await today(orgId), type = (await typesOf(tx, orgId)).find((t) => t.code === d.type)
  if (!type) throw new PayrollError("Choose the kind of claim", 422, { type: "Choose another kind" })
  if (d.spentOn > now) throw new PayrollError("The date of the bill is in the future", 422, { spentOn: "Choose an earlier day" })
  if (d.spentOn < addDays(now, -MAX_AGE_DAYS)) throw new PayrollError("The bill is older than a year. Ask HR", 422, { spentOn: "Older than a year" })
  if (!(await tx.employee.count({ where: { id: employeeId, orgId, ...PAID_HERE } }))) throw new PayrollError("Your salary is not paid here, so a claim cannot be paid with it")
  const month = monthOf(d.spentOn)
  const same = await tx.reimbursementClaim.findMany({ where: { orgId, employeeId, type: type.code, status: { in: [...OPEN] }, spentOn: { gte: toDay(firstDay(month)), lte: toDay(lastDay(month)) } } })
  if (same.some((c) => isoDay(c.spentOn) === d.spentOn && c.amount.eq(d.amount) && c.note === d.note)) throw new PayrollError("You have sent this claim already", 409)
  if (type.limit && sum(same.map((c) => c.approved ?? c.amount)).plus(d.amount).gt(type.limit)) {
    const left = D(type.limit).minus(sum(same.map((c) => c.approved ?? c.amount)))
    throw new PayrollError(left.gt(0) ? `The limit for ${type.name} is ₹${type.limit} a month. ₹${text(left)} is left for ${monthName(month)}` : `The limit for ${type.name} in ${monthName(month)} is used up`, 422, { amount: "Above the limit" })
  }
  if (bill.data.byteLength > MAX_DOCUMENT_BYTES) throw new PayrollError(TOO_LARGE)
  const billType = contentTypeOf(bill.name, bill.data)
  if (billType !== "application/pdf" && !billType?.startsWith("image/")) throw new PayrollError("Choose a PDF, JPG or PNG file")
  const billUrl = await saveFile(`${orgId}/claim-bills/${employeeId}/${randomUUID()}`, bill.data, billType)
  saved(billUrl)
  const c = await tx.reimbursementClaim.create({ data: { orgId, employeeId, type: type.code, spentOn: toDay(d.spentOn), amount: d.amount, note: d.note, billUrl, billType, billName: cleanFileName(bill.name) } })
  await log({ entity: "claim", entityId: c.id, after: { type: c.type, spentOn: d.spentOn, amount: text(c.amount) } })
}

const claimOf = async (tx: PayrollTx, orgId: string, id: string) => {
  const c = await tx.reimbursementClaim.findFirst({ where: { id, orgId }, include: { employee: true } })
  if (!c) throw notFound()
  return c
}
const CHANGED = "Somebody has just changed this claim. Reload the page."

export async function withdrawClaim({ tx, actor, allow, log }: PayrollContext, d: { claimId: string }) {
  const c = await claimOf(tx, actor.orgId, d.claimId)
  await allow({ employeeId: c.employeeId })
  const { count } = await tx.reimbursementClaim.updateMany({ where: { id: c.id, orgId: actor.orgId, status: "PENDING" }, data: { status: "WITHDRAWN" } })
  if (!count) throw new PayrollError("Somebody has decided this claim already", 409)
  await log({ entity: "claim", entityId: c.id, before: { status: c.status }, after: { status: "WITHDRAWN" } })
  return { message: "Claim taken back" }
}

export async function openBill({ tx, actor, allow, log }: PayrollContext, claimId: string) {
  const c = await claimOf(tx, actor.orgId, claimId)
  await allow({ employeeId: c.employeeId })
  if (!c.billUrl) throw notFound()
  if (c.employeeId !== actor.employeeId) await log({ entity: "claim", entityId: c.id, after: { employeeId: c.employeeId, bill: "opened" } })
  const body = await openFile(c.billUrl)
  if (!body) throw new PayrollError("The file is missing in the storage", 404)
  return { name: c.billName ?? "Bill", contentType: c.billType, size: null, body }
}

export async function decideClaim({ tx, actor, scope, allow, log }: PayrollContext, d: z.infer<typeof decideClaimInput>) {
  const c = await claimOf(tx, actor.orgId, d.claimId)
  await allow({ employeeId: c.employeeId })
  // An admin can also correct a decision, until the claim is in payroll
  const from = scope === "ALL" ? ["PENDING" as const, "APPROVED" as const, "REJECTED" as const] : ["PENDING" as const]
  const approved = d.approve ? D(d.amount ?? c.amount) : null, note = d.note || null
  if (approved?.gt(c.amount)) throw new PayrollError("You cannot approve more than the claim", 422, { amount: "More than the claim" })
  if (approved?.lt(c.amount) && (note ?? "").length < 3) throw new PayrollError("Write why you approve less", 422, { note: "Write the reason" })
  if (d.approve && c.status === "REJECTED") {
    await lock(tx, `claims:${c.employeeId}`) // the limit can be used up by another claim since then
    const month = monthOf(isoDay(c.spentOn)), type = await tx.salaryComponent.findFirst({ where: { orgId: actor.orgId, code: c.type } })
    const other = await tx.reimbursementClaim.findMany({ where: { orgId: actor.orgId, employeeId: c.employeeId, type: c.type, id: { not: c.id }, status: { in: [...OPEN] }, spentOn: { gte: toDay(firstDay(month)), lte: toDay(lastDay(month)) } } })
    if (type?.claimLimit && sum(other.map((o) => o.approved ?? o.amount)).plus(approved!).gt(type.claimLimit)) throw new PayrollError(`This is above the limit of ${type.name} in ${monthName(month)}`, 422, { amount: "Above the limit" })
  }
  const status = d.approve ? "APPROVED" as const : "REJECTED" as const
  const { count } = await tx.reimbursementClaim.updateMany({ where: { id: c.id, orgId: actor.orgId, status: { in: from }, updatedAt: c.updatedAt }, data: { status, approved: approved && text(approved), decisionNote: note, decidedById: actor.userId, decidedAt: new Date() } })
  if (!count) throw new PayrollError(CHANGED, 409)
  await log({ entity: "claim", entityId: c.id, before: { status: c.status, approved: c.approved && text(c.approved) }, after: { employeeId: c.employeeId, status, amount: text(c.amount), approved: approved && text(approved), reason: note } })
  return { message: `Claim of ${nameOf(c.employee)} ${d.approve ? "approved" : "rejected"}`, data: { employeeId: c.employeeId } }
}

// ---- Admins

export const MOST = 500
export type ClaimFilter = { search?: string; show: "WAITING" | "READY" | "DONE" }
export const canTravel = async (tx: PayrollTx, orgId: string) => (await tx.organization.findUniqueOrThrow({ where: { id: orgId }, select: { currency: true } })).currency === "INR"

export async function listClaims({ tx, actor, people }: PayrollContext, f: ClaimFilter) {
  const orgId = actor.orgId, include = PERSON, types = await names(tx, orgId), now = await today(orgId), rupees = await canTravel(tx, orgId)
  const found = (f.search ?? "").trim().split(/\s+/).filter(Boolean).map((w): Prisma.EmployeeWhereInput => ({ OR: [{ firstName: { contains: w, mode: "insensitive" } }, { lastName: { contains: w, mode: "insensitive" } }, { employeeCode: { contains: w, mode: "insensitive" } }] }))
  const employee = { AND: [people(), ...found] }
  const status = { WAITING: { in: ["PENDING" as const] }, READY: { in: ["APPROVED" as const] }, DONE: { in: ["REJECTED" as const, "IN_PAYROLL" as const, "PAID" as const] } }[f.show]
  // Travel claims are decided under Travel. Here are only the approved ones
  const ready = { orgId, status: "APPROVED" as const, payrollInputId: null, totalAmount: { gt: 0 } }
  const [claims, travel, periods, waiting, readyClaims, readyTravel] = await Promise.all([
    tx.reimbursementClaim.findMany({ where: { orgId, status, employee }, orderBy: [{ spentOn: "desc" }, { id: "asc" }], take: MOST, include }),
    f.show === "WAITING" || !rupees ? [] : tx.travelExpense.findMany({ where: { ...(f.show === "READY" ? ready : { orgId, payrollInputId: { not: null } }), employee }, orderBy: [{ tripEndDate: "desc" }, { id: "asc" }], take: MOST, include }),
    tx.payrollPeriod.findMany({ where: { orgId, status: "OPEN", cutoffDate: { gte: toDay(now) }, runs: { none: { type: "REGULAR", status: { in: ["SUBMITTED", "APPROVED", "LOCKED", "PAID"] } } } }, orderBy: { month: "asc" } }),
    tx.reimbursementClaim.count({ where: { orgId, status: "PENDING" } }), tx.reimbursementClaim.count({ where: { orgId, status: "APPROVED" } }), rupees ? tx.travelExpense.count({ where: ready }) : 0,
  ])
  const rows: (ClaimView & { mine: boolean })[] = [
    ...claims.map((c) => view(c, types)),
    ...travel.map((t) => ({
      id: t.id, kind: "TRAVEL" as const, employeeId: t.employeeId, person: nameOf(t.employee), code: t.employee.employeeCode, type: `Travel claim EXP-${t.number}`, spentOn: isoDay(t.tripEndDate), amount: text(D(t.totalAmount)), approved: text(D(t.totalAmount)),
      note: t.placeOfVisit, bill: null, status: t.status === "PAID" ? "PAID" as const : t.payrollInputId ? "IN_PAYROLL" as const : "APPROVED" as const, reason: null,
    })),
  ].map((r) => ({ ...r, mine: r.employeeId === actor.employeeId })).sort((a, b) => (a.spentOn < b.spentOn ? 1 : a.spentOn > b.spentOn ? -1 : a.id < b.id ? -1 : 1))
  return {
    rows, cut: claims.length === MOST || travel.length === MOST, types: await typesOf(tx, orgId), counts: { waiting, ready: readyClaims + readyTravel }, otherCurrency: !rupees,
    months: periods.map((p) => ({ id: p.id, name: monthName(monthOf(isoDay(p.month))) })),
  }
}
export type Claims = Awaited<ReturnType<typeof listClaims>>

/** Approved claims become inputs of a month. All of them or none. */
export async function sendToPayroll(c: PayrollContext, d: z.infer<typeof sendClaimsInput>) {
  return addClaims(c, await openMonth(c.tx, c.actor.orgId, d.periodId), d)
}
/** Also for a final settlement, whose month can be finished already */
export async function addClaims({ tx, actor, allow, log }: PayrollContext, p: { id: string; month: string }, d: { claimIds: string[]; travelIds: string[] }) {
  const orgId = actor.orgId, claimIds = [...new Set(d.claimIds)].sort(), travelIds = [...new Set(d.travelIds)].sort()
  const claims = await tx.reimbursementClaim.findMany({ where: { orgId, id: { in: claimIds } } }), travel = await tx.travelExpense.findMany({ where: { orgId, id: { in: travelIds } } })
  if (claims.length !== claimIds.length || travel.length !== travelIds.length) throw notFound()
  if (travel.length && !(await canTravel(tx, orgId))) throw new PayrollError("Travel claims are not in rupees, so payroll cannot pay them")
  for (const employeeId of new Set([...claims, ...travel].map((c) => c.employeeId))) {
    await allow({ employeeId })
    if (await tx.employee.count({ where: { id: employeeId, orgId, ...takesInputs(p.month) } })) continue
    const e = await tx.employee.findFirstOrThrow({ where: { id: employeeId, orgId } })
    throw new PayrollError(`${nameOf(e)} is not paid here in ${monthName(p.month)}. Leave this claim out`)
  }
  if (travel.length) await tx.salaryComponent.createMany({ data: { orgId, code: TRAVEL_CODE, name: "Travel claim", kind: "REIMBURSEMENT", wageClass: "OUTSIDE", taxable: false, reducedByLop: false }, skipDuplicates: true })
  const components = await tx.salaryComponent.findMany({ where: { orgId, kind: "REIMBURSEMENT", code: { in: [TRAVEL_CODE, ...claims.map((c) => c.type)] } } })
  const add = async (source: "CLAIM" | "TRAVEL_EXPENSE", c: { id: string; employeeId: string }, code: string, amount: string, note: string) => {
    const component = components.find((x) => x.code === code)
    if (!component) throw new PayrollError("The kind of this claim was removed or changed. Correct it under Structures")
    const id = newId()
    await tx.payrollInput.create({ data: { id, orgId, periodId: p.id, employeeId: c.employeeId, componentId: component.id, amount, note: note.slice(0, 300), source, sourceId: c.id, createdById: actor.userId } })
    return id
  }
  // First the claim, then the input. Of two people at once, the second one finds it changed
  for (const c of claims) {
    if (!(await tx.reimbursementClaim.updateMany({ where: { id: c.id, orgId, status: "APPROVED" }, data: { status: "IN_PAYROLL" } })).count) throw new PayrollError("One of these claims is not approved, or already in payroll. Reload the page.", 409)
    await add("CLAIM", c, c.type, text(c.approved!), c.note ?? "Claim")
  }
  for (const t of travel) {
    const [free] = await tx.$queryRaw<{ total: number }[]>`SELECT "totalAmount" AS total FROM travel_expenses WHERE id = ${t.id} AND "orgId" = ${orgId} AND status = 'APPROVED' AND "payrollInputId" IS NULL AND "totalAmount" > 0 FOR UPDATE`
    if (!free) throw new PayrollError("One of these travel claims is not approved, paid by Finance, or already in payroll. Reload the page.", 409)
    const payrollInputId = await add("TRAVEL_EXPENSE", t, TRAVEL_CODE, text(D(free.total)), `EXP-${t.number}, ${t.placeOfVisit}`)
    await tx.travelExpense.updateMany({ where: { id: t.id, orgId }, data: { payrollInputId } })
  }
  const n = claims.length + travel.length
  await log({ entity: "payroll_input", entityId: null, after: { month: p.month, claims: claimIds, travelClaims: travelIds } })
  return { message: `${n} ${n === 1 ? "claim is" : "claims are"} in the payroll of ${monthName(p.month)}` }
}

/** Takes claims out of a month before they are paid. They are approved again, so they can be paid later or by Finance. */
export async function releaseClaims(tx: PayrollTx, orgId: string, which: { id: string } | { periodId: string; employeeId: string | { notIn: string[] } }, reason: string) {
  const inputs = await tx.payrollInput.findMany({ where: { orgId, ...which, status: "ACTIVE", source: FROM_CLAIM } }), ids = inputs.map((i) => i.id)
  if (!ids.length) return 0
  await tx.payrollInput.updateMany({ where: { orgId, id: { in: ids } }, data: { status: "CANCELLED", cancelReason: reason } })
  await tx.reimbursementClaim.updateMany({ where: { orgId, id: { in: inputs.filter((i) => i.source === "CLAIM").map((i) => i.sourceId!) }, status: "IN_PAYROLL" }, data: { status: "APPROVED" } })
  await tx.travelExpense.updateMany({ where: { orgId, payrollInputId: { in: ids } }, data: { payrollInputId: null } })
  return ids.length
}

/** After a lock the claims of this run are paid. After an unlock (paidById null) they wait in the month again. */
export async function settleClaims(tx: PayrollTx, orgId: string, runId: string, paidById: string | null) {
  const lines = await tx.payrollRunLine.findMany({ where: { orgId, runEmployee: { runId }, input: { source: FROM_CLAIM } }, select: { inputId: true, input: { select: { source: true, sourceId: true } } } })
  const ids = lines.map((l) => l.inputId!), claims = lines.filter((l) => l.input!.source === "CLAIM").map((l) => l.input!.sourceId!)
  if (!ids.length) return
  await tx.reimbursementClaim.updateMany({ where: { orgId, id: { in: claims } }, data: { status: paidById ? "PAID" : "IN_PAYROLL" } })
  await tx.travelExpense.updateMany({ where: { orgId, payrollInputId: { in: ids } }, data: paidById ? { status: "PAID", paidById, paidAt: new Date() } : { status: "APPROVED", paidById: null, paidAt: null } })
}
