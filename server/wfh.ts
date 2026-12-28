import "server-only"
import type { Prisma } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { isHrApprover } from "@/lib/approval-routing"
import { DAY_MS, isoDay, orgToday } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { employeeContext, workingDays } from "@/lib/holidays"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { withRetry } from "@/lib/retry"
import { getOrgSettings } from "@/lib/settings"
import { canAct, loadRouting, approvedOnSend } from "@/server/approvals"
import { leaveApprovals, person, toPerson, type RequestRow } from "@/server/leave-team"
import { lockPerson } from "@/server/leave-settle"
import { me } from "@/server/run"

const MOST = 50
const MAX_SPAN = 31 // days in one request
const MAX_AHEAD = 90
const OPEN = ["PENDING", "APPROVED", "AUTO_APPROVED"] as const
const todayOf = async (a: Actor) => orgToday((await getOrgSettings(a.orgId)).timezone)
const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`

/** Requests this person may decide on, oldest first. Also the number in the menu. */
export async function waitingWfh(actor: Actor) {
  const [{ routing }, rows] = await Promise.all([
    leaveApprovals(actor),
    unscopedPrisma.wfhRequest.findMany({ where: { orgId: actor.orgId, status: "PENDING", employee: { status: { not: "SEPARATED" } } }, select: { id: true, employeeId: true }, orderBy: { createdAt: "asc" } }),
  ])
  return rows.filter((r) => canAct(routing, actor, "leave", r.employeeId))
}

/** The team's requests in one state, in the shape of the leave requests table. */
export async function wfhTeamRows(actor: Actor, state: "waiting" | "approved" | "rejected"): Promise<RequestRow[]> {
  const { orgId } = actor
  const mine = actor.employeeId ?? "none"
  const where: Prisma.WfhRequestWhereInput =
    state === "waiting"
      ? { id: { in: (await waitingWfh(actor)).slice(0, MOST).map((r) => r.id) } }
      : { status: state === "approved" ? "APPROVED" : "REJECTED", employeeId: { not: mine }, ...(isHrApprover(actor.role) ? {} : { OR: [{ employee: { managerId: mine } }, { approverId: mine }] }) }
  const rows = await unscopedPrisma.wfhRequest.findMany({ where: { orgId, ...where }, include: { employee: { select: person } }, orderBy: state === "waiting" ? { createdAt: "asc" } : { decidedAt: "desc" }, take: MOST })
  const [show, approvers, sameMonth] = await Promise.all([
    getDisplay(),
    unscopedPrisma.employee.findMany({ where: { orgId, id: { in: rows.flatMap((r) => r.approverId ?? []) } }, select: { id: true, firstName: true, lastName: true, displayName: true } }),
    state === "waiting" ? unscopedPrisma.wfhRequest.findMany({ where: { orgId, status: "APPROVED", employeeId: { in: rows.map((r) => r.employeeId) } }, select: { employeeId: true, fromDate: true, days: true } }) : [],
  ])
  const month = (d: Date) => d.toISOString().slice(0, 7)
  return rows.map((r) => {
    const by = approvers.find((a) => a.id === r.approverId)
    const before = sameMonth.filter((x) => x.employeeId === r.employeeId && month(x.fromDate) === month(r.fromDate)).reduce((n, x) => n + x.days, 0)
    return {
      id: r.id,
      person: toPerson(r.employee),
      type: "Work from home",
      reason: r.reason,
      when: show.range(r.fromDate, r.toDate),
      days: daysText(r.days),
      raised: show.at(r.createdAt),
      note: before ? `${daysText(before)} already approved in that month` : null,
      late: false,
      decided: r.decidedAt ? show.on(r.decidedAt) + (by ? ` by ${by.displayName ?? `${by.firstName} ${by.lastName}`.trim()}` : "") : null,
      answer: r.note,
      lines: [],
      certificate: null,
    }
  })
}

export type MyWfhRow = { id: string; when: string; from: string; to: string; dayCount: number; days: string; reason: string; status: string; answer: string | null; canCancel: boolean; running: boolean }

export async function myWfh(actor: Actor): Promise<MyWfhRow[]> {
  if (!actor.employeeId) return []
  const [rows, show, today] = await Promise.all([
    unscopedPrisma.wfhRequest.findMany({ where: { orgId: actor.orgId, employeeId: actor.employeeId }, orderBy: { createdAt: "desc" }, take: 20 }),
    getDisplay(),
    todayOf(actor),
  ])
  return rows.map((r) => ({
    id: r.id,
    when: show.range(r.fromDate, r.toDate),
    from: isoDay(r.fromDate),
    to: isoDay(r.toDate),
    dayCount: Number(r.days),
    days: daysText(r.days),
    reason: r.reason,
    status: r.status,
    answer: r.note,
    canCancel: r.status === "PENDING" || (r.status === "APPROVED" && r.toDate >= today),
    running: r.status === "APPROVED" && r.fromDate < today && r.toDate >= today,
  }))
}

export async function askWfh(actor: Actor, w: { from: Date; to: Date; reason: string }) {
  const employeeId = me(actor)
  const { orgId } = actor
  const today = await todayOf(actor)
  if (w.to < w.from) throw new UserError("The last day cannot be before the first day")
  if (w.from < today) throw new UserError("Choose today or a later day")
  if (w.from.getTime() - today.getTime() > MAX_AHEAD * DAY_MS) throw new UserError(`You can ask up to ${MAX_AHEAD} days ahead`)
  if ((w.to.getTime() - w.from.getTime()) / DAY_MS >= MAX_SPAN) throw new UserError(`One request can cover up to ${MAX_SPAN} days`)
  const days = workingDays(await employeeContext(orgId, employeeId, w.from, w.to), w.from, w.to)
  if (!days) throw new UserError("The selected dates have no working days")
  const overlap = { orgId, employeeId, fromDate: { lte: w.to }, toDate: { gte: w.from }, status: { in: [...OPEN] } }
  // Serializable like applyLeave, so the same days cannot be asked for twice, as leave or as work from home
  const approved = await withRetry(() => unscopedPrisma.$transaction(async (tx) => {
    if (await tx.wfhRequest.count({ where: overlap })) throw new UserError("You already asked to work from home on some of these days")
    if (await tx.leaveRequest.count({ where: overlap })) throw new UserError("You have leave on some of these days")
    // A Super Admin with no reporting manager has no approver: approved as it is sent
    const atOnce = await approvedOnSend(tx, orgId, employeeId)
    await tx.wfhRequest.create({ data: { orgId, employeeId, fromDate: w.from, toDate: w.to, days, reason: w.reason, ...(atOnce ? { status: "APPROVED" as const, decidedAt: new Date() } : {}) } })
    return atOnce
  }, { isolationLevel: "Serializable" }))
  return { days, approved }
}

/**
 * Takes back a request that waits, or approved days. Days that have passed stay: an approved request
 * that already runs ends yesterday, so someone who falls ill can ask for leave from today.
 */
export async function cancelWfh(actor: Actor, id: string): Promise<"all" | "rest"> {
  const { orgId } = actor
  const today = await todayOf(actor)
  return unscopedPrisma.$transaction(async (tx) => {
    const own = { id, orgId, employeeId: me(actor), OR: [{ status: "PENDING" as const }, { status: "APPROVED" as const, toDate: { gte: today } }] }
    await lockPerson(tx, own.employeeId)
    const r = await tx.wfhRequest.findFirst({ where: own })
    if (!r) throw new UserError("This request can no longer be cancelled. Reload the page.")
    const end = new Date(today.getTime() - DAY_MS)
    const kept = r.status === "APPROVED" && r.fromDate < today ? workingDays(await employeeContext(orgId, r.employeeId, r.fromDate, end), r.fromDate, end) : 0
    await tx.wfhRequest.update({ where: { id }, data: kept ? { toDate: end, days: kept } : { status: "CANCELLED" } })
    return kept ? "rest" : "all"
  })
}

export async function decideWfh(actor: Actor, id: string, reject: string | null) {
  return unscopedPrisma.$transaction(async (tx) => {
    const r = await tx.wfhRequest.findFirst({ where: { id, orgId: actor.orgId, status: "PENDING" } })
    if (!r) throw new UserError("This request was already handled. Reload the page.")
    if (!canAct(await loadRouting(tx, actor.orgId), actor, "leave", r.employeeId)) throw new UserError("This request is not waiting for you")
    await lockPerson(tx, r.employeeId)
    if (reject === null && (await tx.leaveRequest.count({ where: { orgId: actor.orgId, employeeId: r.employeeId, status: { in: ["APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: r.toDate }, toDate: { gte: r.fromDate } } })))
      throw new UserError("Leave is already approved on some of these days. Reject this request.")
    const { count } = await tx.wfhRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status: reject === null ? "APPROVED" : "REJECTED", note: reject, approverId: actor.employeeId, decidedAt: new Date() },
    })
    if (!count) throw new UserError("This request was already handled. Reload the page.")
    return r
  })
}
