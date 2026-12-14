// Who approves a request. Pure functions: the server loads the reporting lines once and asks here.
// No database code, so the rule can be tested on its own.

import type { ApproverMode } from "@/lib/settings-schema"

export const HR_APPROVER_ROLES = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
export const isHrApprover = (role: string) => HR_APPROVER_ROLES.includes(role)

export type ApprovalKind = "leave" | "timesheet"

export type RouteNode = {
  managerId: string | null
  // Can act today: still employed, sign-in switched on, and not on leave today
  available: boolean
}

// Reporting lines deeper than this are treated as broken (a loop someone created by mistake)
const MAX_DEPTH = 50

/**
 * The employee who should approve a request from `requesterId`, or null when it goes to HR.
 *
 * - "hr": always HR.
 * - "manager": the requester's manager. If that person cannot act today, their manager, and so
 *   on up the line. If nobody up the line can act, HR.
 *
 * Moving someone's reports (M8) or a manager going on leave changes the answer at once:
 * nothing is stored, so every pending request always has someone who can act on it.
 */
export function routeApprover(graph: Map<string, RouteNode>, requesterId: string, mode: ApproverMode): string | null {
  if (mode === "hr") return null
  const seen = new Set([requesterId])
  let current = graph.get(requesterId)?.managerId ?? null
  for (let depth = 0; current && depth < MAX_DEPTH; depth++) {
    if (seen.has(current)) return null // a loop in the reporting lines
    seen.add(current)
    const node = graph.get(current)
    if (!node) return null
    if (node.available) return current
    current = node.managerId
  }
  return null
}

export type Approver = { role: string; employeeId: string | null }

/**
 * May this person approve or reject the request? Nobody acts on their own request. HR roles can
 * always act, so HR is the backup in "manager" mode and the approver in "hr" mode. Anyone else
 * only when the request is routed to them, whatever their role: a team lead with the Employee
 * role approves their reports.
 */
export function canActOn(approver: Approver, requesterId: string, routedTo: string | null): boolean {
  if (approver.employeeId && approver.employeeId === requesterId) return false
  if (isHrApprover(approver.role)) return true
  return !!approver.employeeId && routedTo === approver.employeeId
}

/** Whole days a request has waited, counted from when it was sent. */
export function daysWaiting(since: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - since.getTime()) / 86_400_000))
}
