import "server-only"
import { Prisma, type PrismaClient } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import type { Actor } from "@/lib/access"
import { getOrgSettings } from "@/lib/settings"
import { DAY_MS, orgToday } from "@/lib/dates"
import { onLeaveTodayWhere } from "@/lib/leave-today"
import type { ApproverMode } from "@/lib/settings-schema"
import {
  HR_APPROVER_ROLES,
  approvedAtOnce,
  canActOn,
  ownManagerOnly,
  isHrApprover,
  routeApprover,
  type ApprovalKind,
  type RouteNode,
} from "@/lib/approval-routing"

/*
 * Approval routing for one workspace: who may act on which pending request.
 * Every page, count and action asks here, so the Approvals page, Home, the People dashboard,
 * the Leave page and the approve/reject actions always agree.
 */

type Db = PrismaClient | Prisma.TransactionClient
type Who = Pick<Actor, "role" | "employeeId">

export type Routing = {
  modes: Record<ApprovalKind, ApproverMode>
  reminderDays: number
  graph: Map<string, RouteNode & { userId: string }>
}

// People who can still act: employed and not on long leave. Their sign-in must be on too.
const CAN_ACT_STATUSES = ["ACTIVE", "NOTICE_PERIOD"]

/** The reporting lines, who can act today, and the workspace's approval settings. Two queries. */
export async function loadRouting(db: Db, orgId: string, now: Date = new Date()): Promise<Routing> {
  const settings = await getOrgSettings(orgId)
  const today = orgToday(settings.timezone, now)
  const [people, offToday] = await Promise.all([
    db.employee.findMany({
      where: { orgId },
      select: { id: true, managerId: true, status: true, userId: true, user: { select: { isActive: true, role: true } } },
    }),
    db.leaveRequest.findMany({ where: onLeaveTodayWhere(orgId, today), select: { employeeId: true } }),
  ])
  const off = new Set(offToday.map((l) => l.employeeId))
  return {
    modes: { leave: settings.leaveApprover, timesheet: settings.timesheetApprover },
    reminderDays: settings.approvalReminderDays,
    graph: new Map(
      people.map((p) => [
        p.id,
        {
          managerId: p.managerId,
          userId: p.userId,
          role: p.user.role,
          employed: CAN_ACT_STATUSES.includes(p.status) && p.user.isActive,
          available: CAN_ACT_STATUSES.includes(p.status) && p.user.isActive && !off.has(p.id),
        },
      ])
    ),
  }
}

/** The employee a request is routed to, or null when it is with HR (or, see needsNoApproval, with nobody). */
export function approverFor(r: Routing, kind: ApprovalKind, requesterId: string): string | null {
  return routeApprover(r.graph, requesterId, r.modes[kind])
}

/** May this person approve or reject a request of this kind from this requester? */
export function canAct(r: Routing, who: Who, kind: ApprovalKind, requesterId: string): boolean {
  return canActOn(who, requesterId, approverFor(r, kind, requesterId), ownManagerOnly(r.graph, requesterId))
}

/** A Super Admin with no reporting manager: their requests are approved as soon as they are sent. */
export function needsNoApproval(r: Routing, requesterId: string): boolean {
  return approvedAtOnce(r.graph, requesterId)
}

/**
 * The same answer as needsNoApproval, from two rows: the requester and their manager. For use
 * inside a Serializable transaction, where reading every employee would clash with other
 * requests sent at the same moment.
 */
export async function approvedOnSend(db: Db, orgId: string, requesterId: string): Promise<boolean> {
  const me = await db.employee.findFirst({ where: { id: requesterId, orgId }, select: { managerId: true, user: { select: { role: true } } } })
  if (me?.user.role !== "SUPER_ADMIN") return false
  if (!me.managerId || me.managerId === requesterId) return true
  const manager = await db.employee.findFirst({ where: { id: me.managerId, orgId }, select: { status: true, user: { select: { isActive: true } } } })
  return !(manager && CAN_ACT_STATUSES.includes(manager.status) && manager.user.isActive)
}

/** Whether the Approvals page is for this person: HR roles, and anyone with direct reports. */
export function canSeeApprovals(r: Routing, who: Who): boolean {
  if (isHrApprover(who.role)) return true
  if (!who.employeeId) return false
  for (const node of r.graph.values()) if (node.managerId === who.employeeId) return true
  return false
}

export type PendingItem = { id: string; employeeId: string; since: Date; remindedAt: Date | null }
export type Pending = Record<ApprovalKind, PendingItem[]>

/** Every request waiting for a decision in the workspace, oldest first. Two queries. */
export async function loadPending(db: Db, orgId: string): Promise<Pending> {
  const [leave, timesheet] = await Promise.all([
    db.leaveRequest.findMany({
      where: { orgId, status: "PENDING" },
      select: { id: true, employeeId: true, createdAt: true, remindedAt: true },
      orderBy: { createdAt: "asc" },
    }),
    // A submitted timesheet cannot be edited, so its last change is when it was sent
    db.timesheet.findMany({
      where: { orgId, status: "submitted" },
      select: { id: true, employeeId: true, updatedAt: true, remindedAt: true },
      orderBy: { updatedAt: "asc" },
    }),
  ])
  return {
    leave: leave.map((l) => ({ id: l.id, employeeId: l.employeeId, since: l.createdAt, remindedAt: l.remindedAt })),
    timesheet: timesheet.map((t) => ({ id: t.id, employeeId: t.employeeId, since: t.updatedAt, remindedAt: t.remindedAt })),
  }
}

/** The pending requests this person may act on. */
export function actionable(r: Routing, pending: Pending, who: Who): Pending {
  return {
    leave: pending.leave.filter((p) => canAct(r, who, "leave", p.employeeId)),
    timesheet: pending.timesheet.filter((p) => canAct(r, who, "timesheet", p.employeeId)),
  }
}

export const isOverdue = (r: Routing, p: PendingItem, now: Date) =>
  now.getTime() - p.since.getTime() > r.reminderDays * DAY_MS

/** Everything a page needs: routing, the workspace's pending requests, and this person's share. */
export async function approvalsFor(actor: Pick<Actor, "orgId" | "role" | "employeeId">, now: Date = new Date()) {
  const [routing, pending] = await Promise.all([
    loadRouting(unscopedPrisma, actor.orgId, now),
    loadPending(unscopedPrisma, actor.orgId),
  ])
  return { routing, pending, mine: actionable(routing, pending, actor) }
}

/**
 * Reminds approvers, once per request, about requests waiting longer than the workspace's
 * reminder days. Runs when Home or the Approvals page loads, so there is no scheduled job.
 * Each request is claimed with an update that only succeeds once, so two page loads at the
 * same moment cannot remind twice. A request with HR reminds every active HR user.
 * Best effort: a failure is logged and never breaks the page.
 */
export async function remindOverdue(
  orgId: string,
  orgSlug: string,
  routing: Routing,
  pending: Pending,
  now: Date = new Date()
): Promise<number> {
  try {
    const due = (kind: ApprovalKind) => pending[kind].filter((p) => !p.remindedAt && isOverdue(routing, p, now)).map((p) => p.id)
    const dueLeave = due("leave")
    const dueSheets = due("timesheet")
    if (dueLeave.length === 0 && dueSheets.length === 0) return 0

    const [claimedLeave, claimedSheets] = await Promise.all([
      dueLeave.length
        ? unscopedPrisma.$queryRaw<{ id: string }[]>`
            UPDATE "leave_requests" SET "remindedAt" = ${now}
            WHERE "orgId" = ${orgId} AND "status" = 'PENDING' AND "remindedAt" IS NULL AND "id" IN (${Prisma.join(dueLeave)})
            RETURNING "id"`
        : Promise.resolve([]),
      dueSheets.length
        ? unscopedPrisma.$queryRaw<{ id: string }[]>`
            UPDATE "timesheets" SET "remindedAt" = ${now}
            WHERE "orgId" = ${orgId} AND "status" = 'submitted' AND "remindedAt" IS NULL AND "id" IN (${Prisma.join(dueSheets)})
            RETURNING "id"`
        : Promise.resolve([]),
    ])

    // How many requests each approver (an employee id, or "hr") is being reminded about
    const perApprover = new Map<string, number>()
    const count = (kind: ApprovalKind, ids: { id: string }[]) => {
      const claimed = new Set(ids.map((x) => x.id))
      for (const p of pending[kind]) {
        if (!claimed.has(p.id)) continue
        const to = approverFor(routing, kind, p.employeeId) ?? "hr"
        perApprover.set(to, (perApprover.get(to) ?? 0) + 1)
      }
    }
    count("leave", claimedLeave)
    count("timesheet", claimedSheets)
    if (perApprover.size === 0) return 0

    const hrUsers = perApprover.has("hr")
      ? await unscopedPrisma.user.findMany({
          where: { orgId, isActive: true, role: { in: HR_APPROVER_ROLES as Actor["role"][] } },
          select: { id: true },
        })
      : []

    const notices: Prisma.NotificationCreateManyInput[] = []
    const notice = (userId: string, n: number) =>
      notices.push({
        orgId,
        userId,
        type: "approval",
        title: "Requests waiting for you",
        body: `${n} ${n === 1 ? "request has" : "requests have"} waited more than ${routing.reminderDays} ${routing.reminderDays === 1 ? "day" : "days"}.`,
        link: `/${orgSlug}/people/approvals`,
      })
    for (const [to, n] of perApprover) {
      if (to === "hr") hrUsers.forEach((u) => notice(u.id, n))
      else {
        const userId = routing.graph.get(to)?.userId
        if (userId) notice(userId, n)
      }
    }
    if (notices.length) await unscopedPrisma.notification.createMany({ data: notices })
    return claimedLeave.length + claimedSheets.length
  } catch (e) {
    console.error("[approvals] reminders failed", e)
    return 0
  }
}
