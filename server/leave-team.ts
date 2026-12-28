import "server-only"
import { dayCount } from "@/lib/loss-of-pay"
import { cache } from "react"
import type { LeaveStatus, Prisma, Role } from "@prisma/client"
import type { Actor } from "@/lib/access"
import { daysWaiting, isHrApprover } from "@/lib/approval-routing"
import { SHORT_DATE } from "@/lib/display"
import { onLeaveTodayWhere } from "@/lib/leave-today"
import { leftAfterPending } from "@/lib/load-credits"
import { detailLines, halvesNote, leaveKind, type Details } from "@/lib/leave-fields"
import { getDisplay } from "@/lib/preferences"
import { unscopedPrisma } from "@/lib/prisma"
import { approvalsFor, isOverdue } from "@/server/approvals"
import { certificateState } from "@/server/leave-apply"
import { ACTIVE_STATUSES, clashMap, liveStatus, type LiveStatus } from "@/server/employees-people"

/*
 * The Team part of the leave tracker. "Team" is the people who report to this person. HR looks
 * after everybody, so for HR the leave lists cover the whole company. The pages check with
 * canSeeApprovals who may open it; every list here is limited to what this person may see.
 */

const MOST = 50
const APPROVED: LeaveStatus[] = ["APPROVED", "AUTO_APPROVED"]
export const person = { id: true, employeeCode: true, firstName: true, lastName: true, displayName: true, departmentId: true, user: { select: { image: true } } } as const

export type Person = { id: string; code: string; name: string; image: string | null }
type PersonRow = { id: string; employeeCode: string; firstName: string; lastName: string; displayName: string | null; user: { image: string | null } }
export const toPerson = (e: PersonRow): Person => ({ id: e.id, code: e.employeeCode, name: e.displayName ?? `${e.firstName} ${e.lastName}`.trim(), image: e.user.image })

/** Who approves what. The layout and the page both need it, so it is read once per request. */
const load = cache((orgId: string, role: Role, employeeId: string | null) => approvalsFor({ orgId, role, employeeId }))
export const leaveApprovals = (a: Actor) => load(a.orgId, a.role, a.employeeId)

const reports = (a: Actor): Prisma.EmployeeWhereInput => ({ orgId: a.orgId, managerId: a.employeeId ?? "none", status: { in: [...ACTIVE_STATUSES] } })
export const covered = (a: Actor): Prisma.EmployeeWhereInput =>
  isHrApprover(a.role) ? { orgId: a.orgId, status: { in: [...ACTIVE_STATUSES] } } : reports(a)

export type Reportee = Person & { status: LiveStatus; label: string; waiting: boolean }

/** The people who report to me, what they do today, and whether they wait for an answer on leave. */
export async function reportees(actor: Actor, today: Date): Promise<Reportee[]> {
  const [people, statusOf, waiting, atHome] = await Promise.all([
    unscopedPrisma.employee.findMany({ where: reports(actor), select: person, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] }),
    liveStatus(actor.orgId, today),
    unscopedPrisma.leaveRequest.findMany({ where: { orgId: actor.orgId, status: "PENDING", employee: reports(actor) }, select: { employeeId: true } }),
    unscopedPrisma.wfhRequest.findMany({ where: { orgId: actor.orgId, status: "APPROVED", fromDate: { lte: today }, toDate: { gte: today }, employee: reports(actor) }, select: { employeeId: true } }),
  ])
  const asked = new Set(waiting.map((w) => w.employeeId))
  const home = new Set(atHome.map((w) => w.employeeId))
  return people.map((p) => {
    const now = statusOf(p.id)
    // Approved work from home counts before the person has checked in
    return { ...toPerson(p), ...now, ...(now.status === "pending" && home.has(p.id) ? { status: "wfh" as const } : {}), waiting: asked.has(p.id) }
  })
}

export type AwayRow = Person & { key: string; type: string; location: string | null; when: string; asked: string; approved: boolean; start: string; end: string }

export const countAwayToday = (actor: Actor, today: Date) =>
  unscopedPrisma.leaveRequest.count({ where: { ...onLeaveTodayWhere(actor.orgId, today), employee: covered(actor) } })

/** Who is on leave today, and the leave that is coming: approved, or still waiting for an answer. */
export async function awayRows(actor: Actor, today: Date): Promise<{ today: AwayRow[]; next: AwayRow[]; more: boolean }> {
  const include = { leaveType: { select: { name: true } }, employee: { select: { ...person, location: { select: { name: true } } } } }
  const orderBy = [{ fromDate: "asc" as const }, { createdAt: "asc" as const }]
  const [now, next] = await Promise.all([
    unscopedPrisma.leaveRequest.findMany({ where: { ...onLeaveTodayWhere(actor.orgId, today), employee: covered(actor) }, include, orderBy: { toDate: "asc" } }),
    unscopedPrisma.leaveRequest.findMany({
      where: {
        orgId: actor.orgId,
        employee: covered(actor),
        OR: [{ status: { in: APPROVED }, fromDate: { gt: today } }, { status: "PENDING", toDate: { gte: today } }],
      },
      include, orderBy, take: MOST + 1,
    }),
  ])
  const show = await getDisplay()
  const row = (l: (typeof now)[number]): AwayRow => ({
    ...toPerson(l.employee),
    key: l.id,
    type: l.leaveType.name,
    location: l.employee.location?.name ?? null,
    when: show.range(l.fromDate, l.toDate) + (halvesNote(l) ? ` (${halvesNote(l)})` : ""),
    asked: show.on(l.createdAt, SHORT_DATE),
    approved: l.status !== "PENDING",
    start: l.fromDate.toISOString().slice(0, 10),
    end: l.toDate.toISOString().slice(0, 10),
  })
  return { today: now.map(row), next: next.slice(0, MOST).map(row), more: next.length > MOST }
}

export type RequestRow = {
  id: string
  person: Person
  type: string
  reason: string | null
  when: string
  days: string
  raised: string
  note: string | null // what to look at before deciding
  late: boolean // waiting longer than the reminder days
  decided: string | null // "15 Dec 2026 by Manav Shah"
  answer: string | null // why it was rejected
  lines: string[] // the extra fields of this kind of leave, for example "Covers the work: Ravi Kumar"
  certificate: { href: string; name: string } | { missing: true; required: boolean; due: string | null } | null
}

const requestInclude = { leaveType: { select: { name: true, code: true, madeByApp: true } }, employee: { select: person } } as const
type Found = Prisma.LeaveRequestGetPayload<{ include: typeof requestInclude }>

async function base(rows: Found[]) {
  const show = await getDisplay()
  const states = new Map(await Promise.all(rows.map(async (l) => [l.id, await certificateState(l.orgId, l)] as const)))
  return (l: Found) => {
    const note = halvesNote(l)
    const state = states.get(l.id)
    return {
      id: l.id,
      person: toPerson(l.employee),
      type: l.leaveType.name,
      reason: l.reason || null,
      when: show.range(l.fromDate, l.toDate) + (note ? ` (${note})` : ""),
      days: `${l.days} ${l.days === 1 ? "day" : "days"}${l.lopDays ? `, ${dayCount(l.lopDays)} loss of pay` : ""}`,
      raised: show.at(l.createdAt),
      lines: detailLines(leaveKind(l.leaveType), l.details as Details | null),
      certificate: l.fileUrl
        ? { href: `/api/leave-requests/${l.id}`, name: l.fileName ?? "Certificate" }
        : state && state.need !== "none" && l.status === "PENDING"
          ? { missing: true as const, required: state.need === "required", due: state.due && show.day(state.due, SHORT_DATE) }
          : null,
    }
  }
}

/** Leave this person may approve or reject now, oldest first. The same rule as the actions. */
export async function waitingRequests(actor: Actor, today: Date, now = new Date()): Promise<RequestRow[]> {
  const { routing, mine } = await leaveApprovals(actor)
  const list = mine.leave.slice(0, MOST)
  const rows = await unscopedPrisma.leaveRequest.findMany({
    where: { orgId: actor.orgId, status: "PENDING", id: { in: list.map((p) => p.id) } },
    include: requestInclude,
    orderBy: { createdAt: "asc" },
  })
  const [clashes, leftAfter, toRow] = await Promise.all([
    clashMap(actor.orgId, today, rows),
    leftAfterPending(unscopedPrisma, actor.orgId, rows),
    base(rows),
  ])
  return rows.map((l) => {
    const item = list.find((p) => p.id === l.id)
    const late = !!item && isOverdue(routing, item, now)
    const clash = clashes.get(l.id)
    const notes = [
      (leftAfter.get(l.id) ?? 0) < 0 && "Not enough balance",
      clash && `Same days as ${clash}`,
      late && `Waiting ${daysWaiting(l.createdAt, now)} days`,
    ].filter(Boolean)
    return { ...toRow(l), note: notes.join(" · ") || null, late, decided: null, answer: null }
  })
}

/** Decided requests of my team, or that I decided, newest first. HR sees everybody's. */
export async function decidedRequests(actor: Actor, status: "approved" | "rejected"): Promise<RequestRow[]> {
  const me = actor.employeeId ?? "none"
  const rows = await unscopedPrisma.leaveRequest.findMany({
    where: {
      orgId: actor.orgId,
      employeeId: { not: me },
      status: { in: status === "approved" ? APPROVED : ["REJECTED"] },
      ...(isHrApprover(actor.role) ? {} : { OR: [{ employee: { managerId: me } }, { approverId: me }] }),
    },
    include: requestInclude,
    orderBy: { updatedAt: "desc" },
    take: MOST,
  })
  const ids = [...new Set(rows.map((r) => r.approverId).filter((x) => x !== null))]
  const [approvers, toRow, show] = await Promise.all([
    unscopedPrisma.employee.findMany({ where: { orgId: actor.orgId, id: { in: ids } }, select: { id: true, firstName: true, lastName: true, displayName: true } }),
    base(rows),
    getDisplay(),
  ])
  return rows.map((l) => {
    const by = approvers.find((a) => a.id === l.approverId)
    return {
      ...toRow(l),
      note: null,
      late: false,
      decided: show.on(l.approvedAt ?? l.updatedAt) + (by ? ` by ${by.displayName ?? `${by.firstName} ${by.lastName}`.trim()}` : ""),
      answer: l.rejectionNote || null,
    }
  })
}
