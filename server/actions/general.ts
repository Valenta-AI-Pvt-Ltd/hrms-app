"use server"

import { revalidatePath } from "next/cache"
import type { Role } from "@prisma/client"
import { requireActor } from "@/lib/access"
import { allowCall } from "@/lib/rate-limit"
import { updateOrgSettings } from "@/lib/settings"

const ADMINS: Role[] = ["SUPER_ADMIN", "HR_ADMIN"]

export type GeneralResult = { ok: boolean; message?: string }

export type GeneralInput = {
  weeklyHours: number
  timesheetMaxRows: number
  helpdeskCategories: string[]
  aiEnabled: boolean
}

// Saves the General settings. updateOrgSettings validates every value, locks the workspace row
// and writes the settings.updated audit entry, so nothing is checked or audited twice here.
export async function updateGeneralSettings(orgSlug: string, input: GeneralInput): Promise<GeneralResult> {
  try {
    const actor = await requireActor(orgSlug, ADMINS)
    if (!allowCall(`general:${actor.userId}`, 30, 60 * 60 * 1000))
      return { ok: false, message: "Too many changes. Try again later." }

    const categories = (Array.isArray(input?.helpdeskCategories) ? input.helpdeskCategories : [])
      .map((c) => String(c).trim())
      .filter(Boolean)

    const r = await updateOrgSettings(actor, {
      weeklyHours: Number(input?.weeklyHours),
      timesheetMaxRows: Number(input?.timesheetMaxRows),
      helpdeskCategories: categories,
      ai: { enabled: input?.aiEnabled === true },
    })
    if (!r.ok) return { ok: false, message: r.message === "Not allowed" ? "You do not have permission to do this" : r.message }

    revalidatePath(`/${orgSlug}`, "layout")
    return { ok: true, message: "Saved" }
  } catch (e) {
    if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
      return { ok: false, message: "You do not have permission to do this" }
    console.error("[general]", e)
    return { ok: false, message: "Something went wrong. Please try again." }
  }
}