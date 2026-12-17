"use server"

import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { canAct, loadRouting } from "@/server/approvals"
import { UserError } from "@/lib/employee-edit"
import { notifyEmployee } from "@/lib/notify"
import { decideTimesheet } from "@/server/timesheets"
import { revalidatePath } from "next/cache"


export type ApproveResult = { ok: boolean; message?: string }

function fail(e: unknown): ApproveResult {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if ((e as { code?: string })?.code === "P2034")
    return { ok: false, message: "Another update was happening at the same moment. Please try again." }
  console.error("[approve]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

const shortDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })

type Notice = { employeeId: string; title: string; body: string; type: string; link: string }

// Postgres can reject one of two simultaneous writes (P2034). Try once more.
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if ((e as { code?: string })?.code === "P2034") return await fn()
    throw e
  }
}

/** `seen` is the version of the timesheet on the approver's screen. */
export type ApproveInput = { kind: "Leave"; id: string } | { kind: "Timesheet"; id: string; seen: string }

export async function approveItem(item: ApproveInput, orgSlug: string): Promise<ApproveResult> {
  try {
    const actor = await requireActor(orgSlug)
    const { id } = item
    if (item.kind === "Timesheet") {
      await decideTimesheet(actor, id, true, "", item.seen)
      revalidatePath(`/${orgSlug}`, "layout")
      return { ok: true }
    }
    const out: { notice?: Notice } = {}

    await withRetry(() => unscopedPrisma.$transaction(async (tx) => {
      const req = await tx.leaveRequest.findFirst({
        where: { id, orgId: actor.orgId, status: "PENDING" },
                })
      if (!req) throw new UserError("Request not found or already handled")
      if (actor.employeeId && req.employeeId === actor.employeeId)
        throw new UserError("You cannot approve your own request")
      // Approval routing decides who may act: the routed approver, or HR
      if (!canAct(await loadRouting(tx, actor.orgId), actor, "leave", req.employeeId))
        throw new UserError("This request is not waiting for you")

      const res = await tx.leaveRequest.updateMany({
        where: { id, orgId: actor.orgId, status: "PENDING" },
        data: { status: "APPROVED", approverId: actor.employeeId, approvedAt: new Date() },
      })
      if (res.count === 0) throw new UserError("Request not found or already handled")

      const balance = await tx.leaveBalance.findFirst({
        where: {
          employeeId: req.employeeId,
          leaveTypeId: req.leaveTypeId,
          year: req.fromDate.getUTCFullYear(),
        },
        select: { id: true },
      })
      if (balance) {
        // The database does the subtraction itself, so a request that arrives at the
        // same moment cannot be overwritten
        await tx.leaveBalance.update({
          where: { id: balance.id },
          data: {
            pending: { decrement: req.days },
            used: { increment: req.days },
          },
        })
        await tx.leaveBalance.updateMany({
          where: { id: balance.id, pending: { lt: 0 } },
          data: { pending: 0 },
        })
      }

      out.notice = {
        employeeId: req.employeeId,
        title: "Leave approved",
        body: `Your leave of ${req.days} day${req.days === 1 ? "" : "s"} from ${shortDate(req.fromDate)} was approved.`,
        type: "leave",
        link: `/${orgSlug}/leave`,
      }
    }))

    if (out.notice) await notifyEmployee({ orgId: actor.orgId, ...out.notice })

    revalidatePath(`/${orgSlug}/people`, "layout")
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

export async function approveMany(
  items: ApproveInput[],
  orgSlug: string
): Promise<{ approved: number; failed: number; firstError: string | null }> {
  let approved = 0
  let failed = 0
  let firstError: string | null = null
  for (const it of items.slice(0, 100)) {
    const res = await approveItem(it, orgSlug)
    if (res.ok) approved++
    else {
      failed++
      if (!firstError) firstError = res.message ?? "Failed"
    }
  }
  return { approved, failed, firstError }
}