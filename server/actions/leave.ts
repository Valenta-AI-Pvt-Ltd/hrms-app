"use server"

import { crossesHalf } from "@/lib/leave-accrual"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { canAct, loadRouting, approvedOnSend } from "@/server/approvals"
import { notifyEmployee, SENT_BACK } from "@/lib/notify"
import { UserError } from "@/lib/employee-edit"
import { daysFor } from "@/lib/load-credits"
import { dayCount, lopFor } from "@/lib/loss-of-pay"
import { withRetry } from "@/lib/retry"
import { lockPerson, notAtHome, rebalanceLop, settleBalance } from "@/server/leave-settle"
import { pageUrl } from "@/lib/app-url"
import { queueEmail } from "@/server/emails"
import { tellApprover } from "@/server/tell-approver"
import { ensureBalances, syncCredits } from "@/lib/leave-balances"
import { employeeContext } from "@/lib/holidays"
import { halvesNote, LEAVE_FORMS, leaveKind, leaveLength, readDetails, readHalves, sharesTime } from "@/lib/leave-fields"
import { ACTIVE_STATUSES } from "@/server/employees-people"
import { revalidatePath } from "next/cache"
import type { Role } from "@prisma/client"
import { z } from "zod"
import { deleteDraft, saveDraft } from "@/server/leave-apply"

const HR_ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"]
const DAY = 86400000

const text = (n: number) => z.string().max(n).optional()
const draftSchema = z.object({
  leaveTypeId: text(100), fromDate: text(10), toDate: text(10), fromHalf: text(10), toHalf: text(10), reason: text(500),
  handover: text(100), contact: text(40), relation: text(40), eventDate: text(10),
})

export type LeaveResult = { ok: boolean; message?: string; days?: number; lopDays?: number }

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

export type LeaveAsk = {
  employeeId?: string
  leaveTypeId: string
  fromDate: string
  toDate: string
  fromHalf?: string // "full", "first" or "second"
  toHalf?: string
  reason?: string
  details?: Record<string, unknown> // the extra fields of this kind of leave
  orgId?: string
  orgSlug: string
}

// orgId and employeeId are accepted so existing pages keep compiling,
// but they are ignored. The server uses the signed-in user instead.
export async function applyLeave(data: LeaveAsk): Promise<LeaveResult & { id?: string; approved?: boolean }> {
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
    const halves = readHalves(from, to, data.fromHalf ?? "", data.toHalf ?? "")
    if ("problem" in halves) throw new UserError(halves.problem)

    const leaveType = await unscopedPrisma.leaveType.findFirst({
      where: { id: data.leaveTypeId, orgId: actor.orgId },
      select: { id: true, isActive: true, name: true, code: true, madeByApp: true, isPaid: true, lopWhenShort: true, accrual: true, lapseEachPeriod: true },
    })
    if (!leaveType) throw new UserError("Leave type not found")
    if (!leaveType.isActive) throw new UserError("This leave type is no longer offered")
    // The first half's days end on 30 June, so one request cannot use both halves
    if (leaveType.accrual === "HALF_YEARLY" && leaveType.lapseEachPeriod && crossesHalf(from, to))
      throw new UserError(`${leaveType.name} for January to June ends on 30 June. Send two requests: one up to 30 June and one from 1 July.`)
    const kind = leaveKind(leaveType)
    const form = LEAVE_FORMS[kind]
    if (!form.halfDays && (halves.fromHalf || halves.toHalf)) throw new UserError(`${leaveType.name} is taken in full days only`)
    const reason = (data.reason ?? "").trim().slice(0, 500)
    if (form.reason === "required" && reason.length < 3) throw new UserError(`Write the reason for ${leaveType.name.toLowerCase()}`)
    const sent = data.details && typeof data.details === "object" ? data.details : {}
    const cover = typeof sent.handover === "string" && sent.handover ? sent.handover : null
    const coverer = cover && cover !== actor.employeeId
      ? await unscopedPrisma.employee.findFirst({ where: { id: cover, orgId: actor.orgId, status: { in: [...ACTIVE_STATUSES] } }, select: { id: true, firstName: true, lastName: true, displayName: true } })
      : null
    const read = readDetails(kind, sent, new Map(coverer ? [[coverer.id, coverer.displayName ?? `${coverer.firstName} ${coverer.lastName}`.trim()]] : []))
    if ("problem" in read) throw new UserError(read.problem)

    // Weekend days from the workspace settings, and holidays for this person's location
    // plus workspace-wide ones.
    const calendar = await employeeContext(actor.orgId, actor.employeeId, from, to)
    const span = { fromDate: from, toDate: to, ...halves }
    const days = leaveLength(calendar, span)
    if (days === 0) throw new UserError("The selected dates have no working days")

    const employeeId = actor.employeeId
    const year = from.getUTCFullYear()

    // Create the year's balances the first time they are needed (for example January leave
    // booked in December), with any carry forward. Shared with the profile page and the chat.
    await ensureBalances(unscopedPrisma, actor.orgId, [employeeId], year)

    const { id, atOnce, lopDays } = await withRetry(() => unscopedPrisma.$transaction(
      async (tx) => {
        const balance = await tx.leaveBalance.findFirst({
          where: { orgId: actor.orgId, employeeId, leaveTypeId: leaveType.id, year },
        })
        if (!balance) throw new UserError("No leave balance found")
        // Checked again inside the transaction in case the type was archived a moment ago
        const stillOffered = await tx.leaveType.count({ where: { id: leaveType.id, isActive: true } })
        if (!stillOffered) throw new UserError("This leave type is no longer offered")
        // Granted days and comp off have an end date, so they count only for the days they cover
        const { left, notThen, otherYear } = await daysFor(tx, actor.orgId, { employeeId, leaveTypeId: leaveType.id, days, ...span }, balance)
        // Unpaid leave has no balance to run out of. Paid leave that allows it books the days
        // beyond the balance as loss of pay; otherwise they are refused.
        const lopDays = lopFor(leaveType, days, left)
        if (leaveType.isPaid && days - lopDays > left)
          throw new UserError(`Insufficient balance. Available: ${Math.max(0, left)} days${notThen ? `. ${notThen} extra ${notThen === 1 ? "day" : "days"} cannot be used on these dates` : ""}`)
        if (leaveType.isPaid && otherYear) throw new UserError(`Your leave in ${otherYear} needs the extra days. Choose fewer days or another leave type.`)

        // Two halves of the same day can be asked for separately
        const near = await tx.leaveRequest.findMany({
          where: {
            orgId: actor.orgId,
            employeeId,
            status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] },
            fromDate: { lte: to },
            toDate: { gte: from },
          },
          select: { fromDate: true, toDate: true, fromHalf: true, toHalf: true, isHalfDay: true },
        })
        if (near.some((l) => sharesTime(l, span))) throw new UserError("You already have leave on some of these dates")
        const home = await tx.wfhRequest.count({
          where: { orgId: actor.orgId, employeeId, status: { in: ["PENDING", "APPROVED", "AUTO_APPROVED"] }, fromDate: { lte: to }, toDate: { gte: from } },
        })
        if (home) throw new UserError("You asked to work from home on some of these days. Cancel that request first.")
        const atOnce = await approvedOnSend(tx, actor.orgId, employeeId)

        const created = await tx.leaveRequest.create({
          data: {
            orgId: actor.orgId,
            employeeId,
            leaveTypeId: leaveType.id,
            fromDate: from,
            toDate: to,
            days,
            fromHalf: halves.fromHalf,
            toHalf: halves.toHalf,
            isHalfDay: from.getTime() === to.getTime() && !!halves.fromHalf,
            details: Object.keys(read.details).length ? read.details : undefined,
            reason: reason || null,
            lopDays,
            // A Super Admin with no reporting manager has no approver: approved as it is sent
            ...(atOnce ? { status: "AUTO_APPROVED" as const, approvedAt: new Date() } : { status: "PENDING" as const }),
          },
        })
        // Unpaid leave has no balance to run down, so only paid leave touches it
        if (leaveType.isPaid)
          await tx.leaveBalance.update({
            where: { id: balance.id },
            data: atOnce ? { used: { increment: days - lopDays } } : { pending: { increment: days - lopDays } },
          })
        await syncCredits(tx, actor.orgId, [employeeId])
        // The draft was for this request
        await tx.leaveDraft.deleteMany({ where: { employeeId } })
        return { id: created.id, atOnce, lopDays }
      },
      { isolationLevel: "Serializable" }
    ))
    const note = halvesNote(span)
    if (!atOnce) await tellApprover(actor, "Leave request", `asked for ${days} day${days === 1 ? "" : "s"} of ${leaveType.name.toLowerCase()} from ${shortDate(from)}${note ? ` (${note})` : ""}${lopDays ? `, ${dayCount(lopDays)} of it loss of pay` : ""}.`, "team?tab=requests")

    revalidatePath("/" + actor.orgSlug + "/leave", "layout") // the counts in the menu too
    return { ok: true, days, id, approved: atOnce, lopDays }
  } catch (e) {
    return fail(e)
  }
}

type Decided = { employeeId?: string; days?: number; from?: Date; to?: Date; type?: string }
const longDate = (d?: Date) => d?.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) ?? ""
/** What the emails about a decision can say. */
const leaveVars = (o: Decided) => ({ leave_type: o.type ?? "", leave_days: `${o.days} day${o.days === 1 ? "" : "s"}`, leave_start_date: longDate(o.from), leave_end_date: longDate(o.to) })

export async function approveLeave(data: { requestId: string; orgId?: string; orgSlug: string }): Promise<LeaveResult> {
  try {
    const actor = await requireActor(data.orgSlug)
    const out: Decided = {}

    await withRetry(() => unscopedPrisma.$transaction(async (tx) => {
      const req = await tx.leaveRequest.findFirst({
        where: { id: data.requestId, orgId: actor.orgId, status: "PENDING" },
        include: { leaveType: { select: { name: true } } },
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
      await rebalanceLop(tx, req)
      out.employeeId = req.employeeId
      out.days = req.days
      out.from = req.fromDate
      out.to = req.toDate
      out.type = req.leaveType.name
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
      await queueEmail(actor.orgId, "leave-approved", {
        to: { employeeId: out.employeeId }, about: out.employeeId,
        vars: { ...leaveVars(out), approval_status: "Approved", link: pageUrl(`/${actor.orgSlug}/leave`) },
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
    const out: Decided = {}
    const reason = (data.reason ?? "").slice(0, 500)

    await withRetry(() => unscopedPrisma.$transaction(async (tx) => {
      const req = await tx.leaveRequest.findFirst({
        where: { id: data.requestId, orgId: actor.orgId, status: "PENDING" },
        include: { leaveType: { select: { name: true } } },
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
      await rebalanceLop(tx, req)
      out.employeeId = req.employeeId
      out.days = req.days
      out.from = req.fromDate
      out.to = req.toDate
      out.type = req.leaveType.name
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
      await queueEmail(actor.orgId, "leave-rejected", {
        to: { employeeId: out.employeeId }, about: out.employeeId,
        vars: { ...leaveVars(out), approval_status: "Rejected", reason: reason.trim() || "No reason was given", link: pageUrl(`/${actor.orgSlug}/leave`) },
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
      await rebalanceLop(tx, req)
    }))

    revalidatePath("/" + actor.orgSlug + "/leave", "layout") // the counts in the menu too
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}
/** Keeps the form for later. The file is not kept. */
export async function saveLeaveDraft(orgSlug: string, input: unknown): Promise<LeaveResult> {
  try {
    const actor = await requireActor(orgSlug)
    const data = draftSchema.safeParse(input)
    if (!data.success) throw new UserError("The draft could not be read. Check the form.")
    await saveDraft(actor, Object.fromEntries(Object.entries(data.data).filter(([, v]) => v)))
    return { ok: true, message: "Draft saved. It is here when you come back." }
  } catch (e) {
    return fail(e)
  }
}

export async function deleteLeaveDraft(orgSlug: string): Promise<LeaveResult> {
  try {
    await deleteDraft(await requireActor(orgSlug))
    revalidatePath("/" + orgSlug + "/leave")
    return { ok: true, message: "Draft deleted" }
  } catch (e) {
    return fail(e)
  }
}
