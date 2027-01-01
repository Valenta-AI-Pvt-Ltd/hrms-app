import type { Role } from "@prisma/client"
import { mutable } from "@/lib/notice-types"
import { unscopedPrisma } from "@/lib/prisma"

// Titles of notices that tell someone a request came back to them. Home counts the unread ones,
// so the actions and Home must use these constants rather than their own strings.
export const SENT_BACK = {
  leave: { type: "leave", title: "Leave rejected" },
  timesheet: { type: "timesheet", title: "Timesheet sent back" },
} as const

type Notice = {
  orgId: string
  employeeId: string // the person who should be told
  title: string
  body: string
  type: string
  link?: string
}

// Only links inside this app are allowed. "//host" and "https://..." are refused.
export function safeLink(link?: string | null): string | null {
  if (!link) return null
  if (!link.startsWith("/") || link.startsWith("//") || link.includes("\\")) return null
  return link.slice(0, 300)
}

/** Tells every active HR person in the workspace, except the one who did it. Best effort. */
export async function notifyHr(n: Omit<Notice, "employeeId"> & { exceptUserId: string; roles?: Role[] }) {
  try {
    const hr = await unscopedPrisma.user.findMany({
      where: { orgId: n.orgId, isActive: true, role: { in: n.roles ?? ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"] }, id: { not: n.exceptUserId } },
      select: { id: true },
    })
    await unscopedPrisma.notification.createMany({
      data: hr.map((u) => ({ orgId: n.orgId, userId: u.id, title: n.title.slice(0, 120), body: n.body.slice(0, 500), type: n.type, link: safeLink(n.link) })),
    })
  } catch {
    // ignore
  }
}

// Best effort: a failed notification must never break the action that triggered it.
export async function notifyEmployee(n: Notice) {
  try {
    const emp = await unscopedPrisma.employee.findFirst({
      where: { id: n.employeeId, orgId: n.orgId },
      select: { userId: true },
    })
    if (!emp) return
    await notifyUser({ ...n, userId: emp.userId })
  } catch {
    // ignore
  }
}

/** Tells one person, unless they switched this kind of notice off. Best effort. */
export async function notifyUser(n: Omit<Notice, "employeeId"> & { userId: string }) {
  try {
    if (mutable(n.type)) {
      const p = await unscopedPrisma.userPreference.findUnique({ where: { userId: n.userId }, select: { muted: true } })
      if (p?.muted.includes(n.type)) return
    }
    await unscopedPrisma.notification.create({
      data: { orgId: n.orgId, userId: n.userId, title: n.title.slice(0, 120), body: n.body.slice(0, 500), type: n.type, link: safeLink(n.link) },
    })
  } catch {
    // ignore
  }
}

/** The same notice for many people at once. Only for a kind that nobody can switch off. Best effort. */
export async function notifyPeople(n: Omit<Notice, "employeeId"> & { employeeIds: string[] }) {
  try {
    const people = await unscopedPrisma.employee.findMany({ where: { orgId: n.orgId, id: { in: n.employeeIds } }, select: { userId: true } })
    await unscopedPrisma.notification.createMany({ data: people.map((e) => ({ orgId: n.orgId, userId: e.userId, title: n.title.slice(0, 120), body: n.body.slice(0, 500), type: n.type, link: safeLink(n.link) })) })
  } catch {
    // ignore
  }
}
