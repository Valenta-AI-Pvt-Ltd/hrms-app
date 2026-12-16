"use server"

import { revalidatePath } from "next/cache"
import { requireActor } from "@/lib/access"
import { updateOrgSettings } from "@/lib/settings"

export type ApprovalSettingsResult = { ok: boolean; message: string }

/**
 * Saves who approves leave and timesheets, and after how many days a waiting request reminds
 * its approver. Validation, the workspace lock and the audit entry are in updateOrgSettings.
 * Pending requests follow the new setting at once: nothing about routing is stored on them.
 */
export async function saveApprovalSettings(
  orgSlug: string,
  input: { leaveApprover: unknown; timesheetApprover: unknown; approvalReminderDays: unknown }
): Promise<ApprovalSettingsResult> {
  try {
    const actor = await requireActor(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
    const r = await updateOrgSettings(actor, {
      leaveApprover: input.leaveApprover,
      timesheetApprover: input.timesheetApprover,
      approvalReminderDays: input.approvalReminderDays,
    })
    if (!r.ok) {
      return { ok: false, message: r.message === "Not allowed" ? "You do not have permission to do this" : r.message }
    }
    revalidatePath(`/${orgSlug}`, "layout")
    return { ok: true, message: "Saved. Requests already waiting follow the new setting from now." }
  } catch (e) {
    if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
      return { ok: false, message: "You do not have permission to do this" }
    console.error("[approval-settings]", e)
    return { ok: false, message: "Could not save the settings. Try again." }
  }
}
