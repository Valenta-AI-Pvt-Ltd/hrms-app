"use server"

import { isAuthError, requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { allowCall } from "@/lib/rate-limit"
import { updateOrgSettings } from "@/lib/settings"
import { run, type RunResult } from "@/server/run"
import { need, loadScope, NotAllowed } from "@/server/analytics/scope"
import { peopleBehind } from "@/server/analytics/views"

export type BehindResult = { ok: true; data: Awaited<ReturnType<typeof peopleBehind>> } | { ok: false; message: string }

/** The people behind a figure or a mark, with the filters of the page. Only those the viewer may see. */
export async function peopleBehindAction(orgSlug: string, what: string, asked: Record<string, string>, on?: string): Promise<BehindResult> {
  try {
    const actor = await requireActor(orgSlug)
    if (!allowCall(`analytics-list:${actor.userId}`, 60, 60_000)) throw new UserError("Too many requests. Try again in a minute.")
    return { ok: true, data: await peopleBehind(await loadScope(actor, asked && typeof asked === "object" ? asked : {}), String(what), typeof on === "string" ? on : undefined) }
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message }
    if (e instanceof NotAllowed || isAuthError(e)) return { ok: false, message: "You do not have permission to do this" }
    console.error("[analytics]", e)
    return { ok: false, message: "The list could not be loaded. Please try again." }
  }
}

export async function saveAnalyticsSettings(orgSlug: string, input: { lateAfterMinutes: number; historyStart: string }): Promise<RunResult> {
  return run(orgSlug, "analytics-settings", async (actor) => {
    try { need(actor, "analytics.configure") } catch { throw new UserError("You do not have permission to do this") }
    const historyStart = String(input?.historyStart ?? "")
    if (historyStart > new Date().toISOString().slice(0, 10)) throw new UserError("The start date cannot be in the future")
    const r = await updateOrgSettings(actor, { lateAfterMinutes: Number(input?.lateAfterMinutes), historyStart })
    if (!r.ok) throw new UserError(r.message)
    return "Saved"
  })
}
