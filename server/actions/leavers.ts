"use server"

import { fromBalance } from "@/lib/loss-of-pay"
import { z } from "zod"
import { revalidatePath } from "next/cache"
import type { Prisma, Role } from "@prisma/client"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor, type Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { getOrgSettings } from "@/lib/settings"
import { orgToday } from "@/lib/dates"
import { employeeContext } from "@/lib/holidays"
import { leaveLength } from "@/lib/leave-fields"
import { seatUsage } from "@/lib/seats"
import { notifyEmployee } from "@/lib/notify"
import { syncCredits } from "@/lib/leave-balances"

const HR_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
const ADMIN_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]
const DAY = 86_400_000

export type Person = { id: string; name: string }

export type LeaverPreview =
  | {
      ok: true
      name: string
      reports: Person[]
      managers: Person[] // who can take over the reports
      pendingLeave: number
      futureLeave: number // approved leave starting after the exit date: cancelled
      shortenedLeave: number // approved leave running past the exit date: cut at the exit date
      invites: number
    }
  | { ok: false; message: string }

export type LeaverResult = { ok: true; message: string } | { ok: false; message: string }

class UserError extends Error {}

function failure(e: unknown): { ok: false; message: string } {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
    return { ok: false, message: "You do not have permission to do this" }
  if ((e as { code?: string })?.code === "P2034")
    return { ok: false, message: "Another change was happening at the same moment. Please try again." }
  console.error("[leavers]", e)
  return { ok: false, message: "Something went wrong. Please try again." }
}

type Tx = Prisma.TransactionClient
const id = z.string().min(1).max(100)
const iso = (d: Date) => d.toISOString().slice(0, 10)
const nameOf = (e: { firstName: string; lastName: string; displayName?: string | null }) =>
  e.displayName || `${e.firstName} ${e.lastName}`.trim()

function parseDay(s: unknown): Date | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(s + "T00:00:00Z")
  return isNaN(d.getTime()) || iso(d) !== s ? null : d
}

/**
 * Serializable, under the workspace advisory lock (shared with user changes and the import),
 * so two admins acting on the same people, or a leaver applying for leave at that moment,
 * are handled one after the other. Re-checks inside that the actor is still an active HR user.
 */
async function locked<T>(actor: Actor, fn: (tx: Tx, actorRole: Role) => Promise<T>): Promise<T> {
  const run = () =>
    unscopedPrisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actor.orgId}))`
        const me = await tx.user.findFirst({
          where: { id: actor.userId, orgId: actor.orgId },
          select: { role: true, isActive: true },
        })
        if (!me || !me.isActive || !HR_ROLES.includes(me.role)) throw new UserError("You do not have permission to do this")
        return fn(tx, me.role)
      },
      { isolationLevel: "Serializable", timeout: 20000 }
    )
  try {
    return await run()
  } catch (e) {
    if ((e as { code?: string })?.code === "P2034") return run()
    throw e
  }
}

async function loadEmployee(db: Tx | typeof unscopedPrisma, orgId: string, employeeId: string) {
  const emp = await db.employee.findFirst({
    where: { id: employeeId, orgId },
    select: {
      id: true, firstName: true, lastName: true, displayName: true, status: true, joinDate: true, exitDate: true,
      user: { select: { id: true, email: true, role: true, isActive: true } },
    },
  })
  // Someone from another workspace gets the same answer as someone who does not exist
  if (!emp) throw new UserError("Employee not found")
  return emp
}

// HR Managers may not offboard admins; HR Admins may not offboard Super Admins
function assertCanManage(actorRole: Role, targetRole: Role) {
  if (targetRole === "SUPER_ADMIN" && actorRole !== "SUPER_ADMIN")
    throw new UserError("Only a Super Admin can do this for a Super Admin")
  if (targetRole === "HR_ADMIN" && !ADMIN_ROLES.includes(actorRole))
    throw new UserError("Only an admin can do this for an HR Admin")
}

/** Everyone below the leaver in the reporting tree: none of them can take over the team. */
async function teamBelow(db: Tx | typeof unscopedPrisma, orgId: string, employeeId: string): Promise<Set<string>> {
  const below = new Set<string>()
  let frontier = [employeeId]
  for (let depth = 0; depth < 50 && frontier.length > 0; depth++) {
    const next = await db.employee.findMany({
      where: { orgId, managerId: { in: frontier } },
      select: { id: true },
    })
    frontier = next.map((n) => n.id).filter((x) => !below.has(x) && x !== employeeId)
    frontier.forEach((x) => below.add(x))
  }
  return below
}

async function exitDateFor(orgId: string, raw: unknown, joinDate: Date | null) {
  const exit = parseDay(raw)
  if (!exit) throw new UserError("Enter a valid exit date")
  const { timezone } = await getOrgSettings(orgId)
  const today = orgToday(timezone)
  // Sign-in is switched off at once, so a future date would cut access early
  if (exit > today) throw new UserError("The exit date cannot be in the future. Mark people as left on or after their last day.")
  if (joinDate && exit < joinDate) throw new UserError("The exit date is before the joining date")
  if (exit.getTime() < today.getTime() - 366 * DAY) throw new UserError("The exit date is more than a year ago")
  return exit
}

/** The leave that offboarding would change, for the preview and the action itself. */
async function leaveToSettle(db: Tx | typeof unscopedPrisma, orgId: string, employeeId: string, exit: Date) {
  const rows = await db.leaveRequest.findMany({
    where: {
      orgId,
      employeeId,
      OR: [
        { status: "PENDING" },
        { status: { in: ["APPROVED", "AUTO_APPROVED"] }, toDate: { gt: exit } },
      ],
    },
    select: { id: true, leaveTypeId: true, fromDate: true, toDate: true, days: true, lopDays: true, status: true, fromHalf: true, toHalf: true, isHalfDay: true },
  })
  return {
    pending: rows.filter((r) => r.status === "PENDING"),
    future: rows.filter((r) => r.status !== "PENDING" && r.fromDate > exit),
    shortened: rows.filter((r) => r.status !== "PENDING" && r.fromDate <= exit && r.toDate > exit),
  }
}

async function activePeople(orgId: string, exclude: Set<string>): Promise<Person[]> {
  const rows = await unscopedPrisma.employee.findMany({
    where: { orgId, status: { not: "SEPARATED" }, user: { isActive: true }, id: { notIn: [...exclude] } },
    select: { id: true, firstName: true, lastName: true, displayName: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    take: 500,
  })
  return rows.map((r) => ({ id: r.id, name: nameOf(r) }))
}

/** What marking this person as left would do, shown before HR confirms. Changes nothing. */
export async function offboardingPreview(orgSlug: string, employeeId: string, exitDate: string): Promise<LeaverPreview> {
  try {
    const actor = await requireActor(orgSlug, HR_ROLES)
    const emp = await loadEmployee(unscopedPrisma, actor.orgId, id.parse(employeeId))
    if (emp.status === "SEPARATED") throw new UserError("This person has already left")
    const exit = await exitDateFor(actor.orgId, exitDate, emp.joinDate)

    const [reports, below, leave, invites] = await Promise.all([
      unscopedPrisma.employee.findMany({
        where: { orgId: actor.orgId, managerId: emp.id, status: { not: "SEPARATED" } },
        select: { id: true, firstName: true, lastName: true, displayName: true },
        orderBy: { firstName: "asc" },
      }),
      teamBelow(unscopedPrisma, actor.orgId, emp.id),
      leaveToSettle(unscopedPrisma, actor.orgId, emp.id, exit),
      unscopedPrisma.organizationInvite.count({
        where: { orgId: actor.orgId, email: emp.user.email, usedAt: null, expiresAt: { gt: new Date() } },
      }),
    ])
    const managers = reports.length > 0 ? await activePeople(actor.orgId, new Set([emp.id, ...below])) : []
    return {
      ok: true,
      name: nameOf(emp),
      reports: reports.map((r) => ({ id: r.id, name: nameOf(r) })),
      managers,
      pendingLeave: leave.pending.length,
      futureLeave: leave.future.length,
      shortenedLeave: leave.shortened.length,
      invites,
    }
  } catch (e) {
    return failure(e)
  }
}

// Gives days back to the balance of the year the request counted against, never below zero
async function giveBack(tx: Tx, orgId: string, employeeId: string, leaveTypeId: string, fromDate: Date, field: "pending" | "used", days: number) {
  if (days <= 0) return
  const where = { orgId, employeeId, leaveTypeId, year: fromDate.getUTCFullYear() }
  await tx.leaveBalance.updateMany({ where, data: { [field]: { decrement: days } } })
  await tx.leaveBalance.updateMany({ where: { ...where, [field]: { lt: 0 } }, data: { [field]: 0 } })
}

const offboardInput = z.object({
  exitDate: z.string(),
  newManagerId: id.nullable().optional(),
})

/**
 * Marks someone as left, in one transaction: status and exit date, sign-in switched off,
 * direct reports moved to a new manager (so their requests reach someone), their own pending
 * leave and leave after the exit date cancelled with the days returned, and unused invites
 * expired. Nothing is deleted: past leave, attendance and timesheets stay.
 */
export async function offboardEmployee(
  orgSlug: string,
  employeeId: string,
  input: z.input<typeof offboardInput>
): Promise<LeaverResult> {
  try {
    const actor = await requireActor(orgSlug, HR_ROLES)
    const empId = id.parse(employeeId)
    const p = offboardInput.safeParse(input)
    if (!p.success) throw new UserError("Check the form and try again")
    if (actor.employeeId === empId) throw new UserError("You cannot mark yourself as left")

    const first = await loadEmployee(unscopedPrisma, actor.orgId, empId)
    const exit = await exitDateFor(actor.orgId, p.data.exitDate, first.joinDate)
    // Working days for leave cut at the exit date, from this person's calendar
    const calendar = await employeeContext(actor.orgId, empId, new Date(exit.getTime() - 366 * DAY), exit)

    const done = await locked(actor, async (tx, actorRole) => {
      const emp = await loadEmployee(tx, actor.orgId, empId)
      if (emp.status === "SEPARATED") throw new UserError("This person has already left")
      if (emp.user.id === actor.userId) throw new UserError("You cannot mark yourself as left")
      assertCanManage(actorRole, emp.user.role)

      if (ADMIN_ROLES.includes(emp.user.role) && emp.user.isActive) {
        const others = await tx.user.count({
          where: { orgId: actor.orgId, isActive: true, role: { in: ADMIN_ROLES }, id: { not: emp.user.id } },
        })
        if (others === 0) throw new UserError("The workspace must keep at least one active admin")
      }

      // Direct reports move to the new manager; approvals follow managerId, so their requests move too
      const reports = await tx.employee.findMany({
        where: { orgId: actor.orgId, managerId: emp.id, status: { not: "SEPARATED" } },
        select: { id: true },
      })
      let newManager: { id: string; name: string } | null = null
      if (reports.length > 0) {
        if (!p.data.newManagerId) throw new UserError(`Choose who ${nameOf(emp)}'s ${reports.length} direct report${reports.length === 1 ? "" : "s"} will report to`)
        const m = await tx.employee.findFirst({
          where: { id: p.data.newManagerId, orgId: actor.orgId },
          select: { id: true, firstName: true, lastName: true, displayName: true, status: true, user: { select: { isActive: true } } },
        })
        if (!m) throw new UserError("New manager not found")
        if (m.id === emp.id) throw new UserError("Choose someone other than the person leaving")
        if (m.status === "SEPARATED" || !m.user.isActive) throw new UserError("The new manager must be an active employee")
        if ((await teamBelow(tx, actor.orgId, emp.id)).has(m.id))
          throw new UserError(`${nameOf(m)} is in ${nameOf(emp)}'s own team, so they cannot take it over`)
        await tx.employee.updateMany({
          where: { id: { in: reports.map((r) => r.id) }, orgId: actor.orgId },
          data: { managerId: m.id },
        })
        newManager = { id: m.id, name: nameOf(m) }
      }

      // Their own leave: pending is cancelled, approved leave after the exit date is cancelled,
      // and approved leave running past it is cut at the exit date. Days go back to the balance.
      const leave = await leaveToSettle(tx, actor.orgId, emp.id, exit)
      for (const r of leave.pending) {
        await tx.leaveRequest.update({ where: { id: r.id }, data: { status: "CANCELLED" } })
        await giveBack(tx, actor.orgId, emp.id, r.leaveTypeId, r.fromDate, "pending", fromBalance(r))
      }
      for (const r of leave.future) {
        await tx.leaveRequest.update({ where: { id: r.id }, data: { status: "CANCELLED" } })
        await giveBack(tx, actor.orgId, emp.id, r.leaveTypeId, r.fromDate, "used", fromBalance(r))
      }
      for (const r of leave.shortened) {
        // The last day is now a whole day; a first day taken from its second half stays a half
        const cut = { ...r, toDate: exit, toHalf: null }
        const kept = leaveLength(calendar, cut)
        // Loss of pay is the last days of the leave, so it is cut first
        const lopDays = Math.max(0, r.lopDays - (r.days - kept))
        await tx.leaveRequest.update({ where: { id: r.id }, data: { toDate: exit, toHalf: null, days: kept, lopDays, isHalfDay: r.fromDate.getTime() === exit.getTime() && !!r.fromHalf } })
        await giveBack(tx, actor.orgId, emp.id, r.leaveTypeId, r.fromDate, "used", fromBalance(r) - fromBalance({ days: kept, lopDays }))
      }
      await syncCredits(tx, actor.orgId, [emp.id])

      const invites = await tx.organizationInvite.updateMany({
        where: { orgId: actor.orgId, email: emp.user.email, usedAt: null, expiresAt: { gt: new Date() } },
        data: { expiresAt: new Date() },
      })
      await tx.employee.update({ where: { id: emp.id }, data: { status: "SEPARATED", exitDate: exit } })
      await tx.user.update({ where: { id: emp.user.id }, data: { isActive: false } })

      await audit(tx, actor, {
        action: AUDIT_ACTIONS.employeeOffboarded,
        entity: "employee",
        entityId: emp.id,
        before: { status: emp.status, exitDate: emp.exitDate ? iso(emp.exitDate) : null, signIn: emp.user.isActive },
        after: {
          status: "SEPARATED",
          exitDate: iso(exit),
          signIn: false,
          reportsMoved: reports.length,
          newManagerId: newManager?.id ?? null,
          leaveCancelled: leave.pending.length + leave.future.length,
          leaveShortened: leave.shortened.length,
          invitesExpired: invites.count,
        },
      })
      return { name: nameOf(emp), reports: reports.length, newManager, leave }
    })

    if (done.newManager && done.reports > 0) {
      await notifyEmployee({
        orgId: actor.orgId,
        employeeId: done.newManager.id,
        title: "New direct reports",
        body: `${done.reports} ${done.reports === 1 ? "person who reported to " + done.name + " now reports" : "people who reported to " + done.name + " now report"} to you. Their pending requests are in your approvals.`,
        type: "people",
        link: `/${orgSlug}/people/approvals`,
      })
    }

    revalidatePath(`/${orgSlug}`, "layout")
    const parts = [`${done.name} is marked as left and can no longer sign in.`]
    if (done.newManager) parts.push(`${done.reports} report${done.reports === 1 ? "" : "s"} moved to ${done.newManager.name}.`)
    const cancelled = done.leave.pending.length + done.leave.future.length
    if (cancelled > 0) parts.push(`${cancelled} leave request${cancelled === 1 ? "" : "s"} cancelled and the days returned.`)
    if (done.leave.shortened.length > 0) parts.push(`${done.leave.shortened.length} cut at the exit date.`)
    return { ok: true, message: parts.join(" ") }
  } catch (e) {
    return failure(e)
  }
}

/** Brings a former employee back: status active and sign-in on again, if a seat is free. */
export async function rehireEmployee(orgSlug: string, employeeId: string): Promise<LeaverResult> {
  try {
    const actor = await requireActor(orgSlug, HR_ROLES)
    const empId = id.parse(employeeId)
    const name = await locked(actor, async (tx, actorRole) => {
      const emp = await loadEmployee(tx, actor.orgId, empId)
      if (emp.status !== "SEPARATED") throw new UserError("This person has not left")
      assertCanManage(actorRole, emp.user.role)
      if (!emp.user.isActive && (await seatUsage(tx, actor.orgId)).left === 0)
        throw new UserError("All seats on your plan are in use. Switch someone off or raise the seat limit first.")
      await tx.employee.update({ where: { id: emp.id }, data: { status: "ACTIVE", exitDate: null } })
      await tx.user.update({ where: { id: emp.user.id }, data: { isActive: true } })
      await audit(tx, actor, {
        action: AUDIT_ACTIONS.employeeRehired,
        entity: "employee",
        entityId: emp.id,
        before: { status: emp.status, exitDate: emp.exitDate ? iso(emp.exitDate) : null, signIn: emp.user.isActive },
        after: { status: "ACTIVE", exitDate: null, signIn: true },
      })
      return nameOf(emp)
    })
    revalidatePath(`/${orgSlug}`, "layout")
    return { ok: true, message: `${name} is active again and can sign in. Set their manager and details on their profile if they changed.` }
  } catch (e) {
    return failure(e)
  }
}
