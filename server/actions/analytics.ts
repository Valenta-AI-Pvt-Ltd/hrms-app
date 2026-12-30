"use server"

import { isAuthError, requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { allowCall } from "@/lib/rate-limit"
import { updateOrgSettings } from "@/lib/settings"
import { FORECAST_SCHEDULES, type ForecastSchedule } from "@/lib/settings-schema"
import { unscopedPrisma } from "@/lib/prisma"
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

const superAdmin = (role: string) => { if (role !== "SUPER_ADMIN") throw new UserError("Only a Super Admin can change this") }

/** How often each group of forecasts is made again without anybody asking. Super Admins only. */
export async function saveForecastSchedule(orgSlug: string, schedule: { people: ForecastSchedule; time: ForecastSchedule }): Promise<RunResult> {
  return run(orgSlug, "analytics-settings", async (actor) => {
    superAdmin(actor.role)
    if (!schedule || typeof schedule !== "object" || !FORECAST_SCHEDULES.includes(schedule.people) || !FORECAST_SCHEDULES.includes(schedule.time)) throw new UserError("Choose how often")
    const r = await updateOrgSettings(actor, { forecastPeopleSchedule: schedule.people, forecastTimeSchedule: schedule.time })
    if (!r.ok) throw new UserError(r.message)
    return "Saved"
  })
}

/** Who besides Super Admins may open Payroll analytics. Only active HR Admins and HR Managers of this company. */
export async function savePayrollAccess(orgSlug: string, userIds: string[]): Promise<RunResult> {
  return run(orgSlug, "analytics-settings", async (actor) => {
    superAdmin(actor.role)
    if (!Array.isArray(userIds) || userIds.length > 50 || userIds.some((id) => typeof id !== "string" || id.length > 40)) throw new UserError("Choose at most 50 people")
    const ids = [...new Set(userIds)]
    const allowed = await unscopedPrisma.user.count({ where: { orgId: actor.orgId, id: { in: ids }, isActive: true, role: { in: ["HR_ADMIN", "HR_MANAGER"] } } })
    if (allowed !== ids.length) throw new UserError("Only active HR Admins and HR Managers can be given access")
    const r = await updateOrgSettings(actor, { payrollAccess: ids })
    if (!r.ok) throw new UserError(r.message)
    return ids.length ? "Saved" : "Saved. Only Super Admins have access now"
  })
}
