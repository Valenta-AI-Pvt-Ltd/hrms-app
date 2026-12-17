"use server"

import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { canAct, loadRouting } from "@/server/approvals"
import { notifyEmployee, SENT_BACK } from "@/lib/notify"
import { UserError } from "@/lib/employee-edit"
import { daysFor } from "@/lib/load-credits"
import { withRetry } from "@/lib/retry"
import { lockPerson, notAtHome, settleBalance } from "@/server/leave-settle"
import { tellApprover } from "@/server/tell-approver"
import { ensureBalances, syncCredits } from "@/lib/leave-balances"
import { employeeContext, workingDays } from "@/lib/holidays"
import { revalidatePath } from "next/cache"
import type { Role } from "@prisma/client"

const HR_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
const DAY = 86400000

export type LeaveResult = { ok: boolean; message?: string; days?: number }

function fail(e: unknown): LeaveResult {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if ((e as { code?: string })?.code === "P2034")
    return { ok: false, message: "Another update was happening at the same moment. Please try again." }
  console.error("[leave]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

const shortDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })

// Midnight UTC of the given date
function parseDate(s: string): Date | null {
  const d = new Date(s)
  if (isNaN(d.getTime())) return null
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

// orgId and employeeId are accepted so existing pages keep compiling,
// but they are ignored. The server uses the signed-in user instead.
export async function applyLeave(data: {
  employeeId?: string
  leaveTypeId: string
  fromDate: string
  toDate: string
  reason?: string
  orgId?: string
  orgSlug: string
}): Promise<LeaveResult> {
  try {
    const actor = await requireActor(data.orgSlug)
    if (!actor.employeeId) throw new UserError("You do not have an employee record")

    const from = parseDate(data.fromDate)
    const to = parseDate(data.toDate)
    if (!from || !to) throw new UserError("Invalid dates")
    if (to < from) throw new UserError("End date must be after start date")
    if ((to.getTime() - from.getTime()) / DAY > 366) throw new UserError("Date range is too long")
    if (from.getUTCFullYear() !== to.getUTCFullYear())
      throw new UserError("Leave cannot span two calendar years. Submit two requests.")

    // Weekend days from the workspace settings, and holidays for this person's location
    // plus workspace-wide ones. Optional holidays still count as working days.
    const calendar = await employeeContext(actor.orgId, actor.employeeId, from, to)
    const days = workingDays(calendar, from, to)
    if (days === 0) throw new UserError("The selected dates have no working days")

    const leaveType = await unscopedPrisma.leaveType.findFirst({
      where: { id: data.leaveTypeId, orgId: actor.orgId },
      select: { id: true, isActive: true },
    })
    if (!leaveType) throw new UserError("Leave type not found")
    if (!leaveType.isActive) throw new UserError("This leave type is no longer offered")

    const employeeId = actor.employeeId
    const year = from.getUTCFullYear()

    // Create the year's balances the first time they are needed (for example January leave
    // booked in December), with any carry forward. Shared with the profile page and the chat.
    await ensureBalances(unscopedPrisma, actor.orgId, [employeeId], year)

    await withRetry(() => unscopedPrisma.$transaction(
      async (tx) => {
        const balance = await tx.leaveBalance.findFirst({
          where: { orgId: actor.orgId, employeeId, leaveTypeId: leaveType.id, year },
        })
        if (!balance) throw new UserError("No leave balance found")
        // Checked again inside the transaction in case the type was archived a moment ago
        const stillOffered = await tx.leaveType.count({ where: { id: leaveType.id, isActive: true } })
        if (!stillOffered) throw new UserError("This leave type is no longer offered")
        // Granted days and comp off have an end date, so they count only for the days they cover
        const { left, notThen, otherYear } = await daysFor(tx, actor.orgId, { employeeId, leaveTypeId: leaveType.id, fromDate: from, toDate: to, days }, balance)
        if (days > left)
          throw new UserError(`Insufficient balance. Available: ${Math.max(0, left)} days${notThen ? `. ${notThen} extra ${notThen === 1 ? "day" : "days"} cannot be used on these dates` : ""}`)
        if (otherYear) throw new UserError(`Your leave in ${otherYear} needs the extra days. Choose fewer days or another leave type.`)

        const overlap = await tx.leaveRequest.findFirst({
          where: {
            orgId: actor.orgId,
            employeeId,
            status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] },
            fromDate: { lte: to },
            toDate: { gte: from },
          },
          select: { id: true },
        })
        if (overlap) throw new UserError("You already have leave on some of these dates")
        const home = await tx.wfhRequest.count({
          where: { orgId: actor.orgId, employeeId, status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: to }, toDate: { gte: from } },
        })
        if (home) throw new UserError("You asked to work from home on some of these days. Cancel that request first.")

        await tx.leaveRequest.create({
          data: {
            orgId: actor.orgId,
            employeeId,
            leaveTypeId: leaveType.id,
            fromDate: from,
            toDate: to,
            days,
            reason: data.reason?.slice(0, 500) ?? null,
            status: "PENDING",
          },
        })
        await tx.leaveBalance.update({
          where: { id: balance.id },
          data: { pending: { increment: days } },
        })
        await syncCredits(tx, actor.orgId, [employeeId])
      },
      { isolationLevel: "Serializable" }
    ))
    await tellApprover(actor, "Leave request", `asked for ${days} day${days === 1 ? "" : "s"} of leave from ${shortDate(from)}.`, "team?tab=requests")

    revalidatePath("/" + actor.orgSlug + "/leave", "layout") // the counts in the menu too
    return { ok: true, days }
  } catch (e) {
    return fail(e)
  }
}

export async function approveLeave(data: { requestId: string; orgId?: string; orgSlug: string }): Promise<LeaveResult> {
  try {
    const actor = await requireActor(data.orgSlug)
    const out: { employeeId?: string; days?: number; from?: Date } = {}

    await withRetry(() => unscopedPrisma.$transaction(async (tx) => {
      const req = await tx.leaveRequest.findFirst({
        where: { id: data.requestId, orgId: actor.orgId, status: "PENDING" },
              })
      if (!req) throw new UserError("Request not found or already handled")
      if (actor.employeeId && req.employeeId === actor.employeeId)
        throw new UserError("You cannot approve your own request")
      // Approval routing decides who may act: the routed approver, or HR
      if (!canAct(await loadRouting(tx, actor.orgId), actor, "leave", req.employeeId))
        throw new UserError("This request is not waiting for you")

      await lockPerson(tx, req.employeeId)
      await notAtHome(tx, req)
      const res = await tx.leaveRequest.updateMany({
        where: { id: req.id, orgId: actor.orgId, status: "PENDING" },
        data: { status: "APPROVED", approverId: actor.employeeId, approvedAt: new Date() },
      })
      if (res.count === 0) throw new UserError("Request not found or already handled")

      await settleBalance(tx, req, true)
      out.employeeId = req.employeeId
      out.days = req.days
      out.from = req.fromDate
    }))

    if (out.employeeId && out.days !== undefined && out.from) {
      await notifyEmployee({
        orgId: actor.orgId,
        employeeId: out.employeeId,
        title: "Leave approved",
        body: `Your leave of ${out.days} day${out.days === 1 ? "" : "s"} from ${shortDate(out.from)} was approved.`,
        type: "leave",
        link: `/${actor.orgSlug}/leave`,
      })
    }

    revalidatePath("/" + actor.orgSlug + "/leave", "layout") // the counts in the menu too
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

export async function rejectLeave(data: { requestId: string; reason: string; orgId?: string; orgSlug: string }): Promise<LeaveResult> {
  try {
    const actor = await requireActor(data.orgSlug)
    const out: { employeeId?: string; days?: number; from?: Date } = {}
    const reason = (data.reason ?? "").slice(0, 500)

    await withRetry(() => unscopedPrisma.$transaction(async (tx) => {
      const req = await tx.leaveRequest.findFirst({
        where: { id: data.requestId, orgId: actor.orgId, status: "PENDING" },
              })
      if (!req) throw new UserError("Request not found or already handled")
      if (actor.employeeId && req.employeeId === actor.employeeId)
        throw new UserError("You cannot reject your own request")
      // Approval routing decides who may act: the routed approver, or HR
      if (!canAct(await loadRouting(tx, actor.orgId), actor, "leave", req.employeeId))
        throw new UserError("This request is not waiting for you")

      const res = await tx.leaveRequest.updateMany({
        where: { id: req.id, orgId: actor.orgId, status: "PENDING" },
        data: {
          status: "REJECTED",
          rejectionNote: reason,
          approverId: actor.employeeId,
        },
      })
      if (res.count === 0) throw new UserError("Request not found or already handled")

      await settleBalance(tx, req, false)
      out.employeeId = req.employeeId
      out.days = req.days
      out.from = req.fromDate
    }))

    if (out.employeeId && out.days !== undefined && out.from) {
      await notifyEmployee({
        orgId: actor.orgId,
        employeeId: out.employeeId,
        title: SENT_BACK.leave.title,
        body: `Your leave of ${out.days} day${out.days === 1 ? "" : "s"} from ${shortDate(out.from)} was rejected.${reason ? " Reason: " + reason : ""}`,
        type: "leave",
        link: `/${actor.orgSlug}/leave`,
      })
    }

    revalidatePath("/" + actor.orgSlug + "/leave", "layout") // the counts in the menu too
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

export async function cancelLeave(data: { requestId: string; orgId?: string; orgSlug: string }): Promise<LeaveResult> {
  try {
    const actor = await requireActor(data.orgSlug)

    await withRetry(() => unscopedPrisma.$transaction(async (tx) => {
      const req = await tx.leaveRequest.findFirst({
        where: { id: data.requestId, orgId: actor.orgId, status: "PENDING" },
      })
      if (!req) throw new UserError("Only pending requests can be cancelled")

      const isOwner = !!actor.employeeId && req.employeeId === actor.employeeId
      if (!isOwner && !HR_ROLES.includes(actor.role)) throw new UserError("You cannot cancel this request")

      const res = await tx.leaveRequest.updateMany({
        where: { id: req.id, orgId: actor.orgId, status: "PENDING" },
        data: { status: "CANCELLED" },
      })
      if (res.count === 0) throw new UserError("Only pending requests can be cancelled")

      await settleBalance(tx, req, false)
    }))

    revalidatePath("/" + actor.orgSlug + "/leave", "layout") // the counts in the menu too
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}