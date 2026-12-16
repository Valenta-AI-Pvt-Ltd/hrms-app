"use server"

import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { canAct, loadRouting } from "@/server/approvals"
import { notifyEmployee, SENT_BACK } from "@/lib/notify"
import { revalidatePath } from "next/cache"


export type ReviewResult = { ok: boolean; message?: string }

// Errors with a message that is safe and useful to show to the user
class UserError extends Error {}

function fail(e: unknown): ReviewResult {
  if (e instanceof UserError) return { ok: false, message: e.message }
  if ((e as { code?: string })?.code === "P2034")
    return { ok: false, message: "Another update was happening at the same moment. Please try again." }
  console.error("[timesheet-review]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again." }
}

const shortDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" })

// Sends a submitted timesheet back to draft so the employee can fix it and submit again.
export async function rejectTimesheet(
  orgSlug: string,
  timesheetId: string,
  reason: string
): Promise<ReviewResult> {
  try {
    const actor = await requireActor(orgSlug)

    const note = String(reason ?? "").trim()
    if (note.length < 3) throw new UserError("Please give a reason (at least 3 characters)")
    if (note.length > 500) throw new UserError("The reason is too long (500 characters at most)")

    const out: { employeeId?: string; weekStart?: Date } = {}

    await unscopedPrisma.$transaction(async (tx) => {
      const sheet = await tx.timesheet.findFirst({
        where: { id: timesheetId, orgId: actor.orgId, status: "submitted" },
              })
      if (!sheet) throw new UserError("Timesheet not found or already handled")
      if (actor.employeeId && sheet.employeeId === actor.employeeId)
        throw new UserError("You cannot reject your own timesheet")
      // Approval routing decides who may act: the routed approver, or HR
      if (!canAct(await loadRouting(tx, actor.orgId), actor, "timesheet", sheet.employeeId))
        throw new UserError("This timesheet is not waiting for you")

      const res = await tx.timesheet.updateMany({
        where: { id: sheet.id, orgId: actor.orgId, status: "submitted" },
        data: { status: "draft" },
      })
      if (res.count === 0) throw new UserError("Timesheet not found or already handled")

      out.employeeId = sheet.employeeId
      out.weekStart = sheet.weekStart
    })

    if (out.employeeId && out.weekStart) {
      await notifyEmployee({
        orgId: actor.orgId,
        employeeId: out.employeeId,
        title: SENT_BACK.timesheet.title,
        body: `Your timesheet for the week of ${shortDate(out.weekStart)} needs changes. Reason: ${note}`,
        type: "timesheet",
        link: `/${orgSlug}/timesheets`,
      })
    }

    revalidatePath(`/${orgSlug}/people`, "layout")
    revalidatePath(`/${orgSlug}/timesheets`)
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}