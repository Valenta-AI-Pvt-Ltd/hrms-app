"use server"

import { unstable_rethrow } from "next/navigation"
import { after } from "next/server"
import { Prisma } from "@prisma/client"
import { z } from "zod"
import type { Actor } from "@/lib/access"
import { audit, AUDIT_ACTIONS } from "@/lib/audit"
import { DAY_MS } from "@/lib/dates"
import { UserError } from "@/lib/employee-edit"
import { assumptionsSchema, type Assumptions } from "@/lib/forecast/scenario"
import { unscopedPrisma } from "@/lib/prisma"
import { need } from "@/server/analytics/scope"
import { history, loadWho, openForecast, type HistoryPage } from "@/server/forecasting/load"
import { requireActor } from "@/lib/access"
import { freeStuck, queueRun, workOn } from "@/server/forecasting/make"
import { run, valid, type RunResult } from "@/server/run"

const PER_DAY = 10
const MAX_SCENARIOS = 50
const allowed = (actor: Actor, permission: string) => { try { need(actor, permission) } catch { throw new UserError("You do not have permission to do this") } }

/** Puts a run in the line and answers at once. The work goes on after the answer. */
export async function startForecast(orgSlug: string): Promise<RunResult> {
  return run(orgSlug, "forecast-run", async (actor) => {
    allowed(actor, "forecasting.run")
    await freeStuck(actor.orgId)
    const active = await unscopedPrisma.forecastRun.findUnique({ where: { activeKey: actor.orgId } })
    if (active) {
      // One that nobody works on, because the server stopped, is picked up here. Two workers cannot take the same one
      if (active.status === "WAITING") after(() => workOn(active.id))
      return "The forecasts are being made already"
    }
    const mine = await unscopedPrisma.forecastRun.count({ where: { orgId: actor.orgId, startedById: actor.userId, createdAt: { gt: new Date(Date.now() - DAY_MS) } } })
    if (mine >= PER_DAY) throw new UserError(`You can do this ${PER_DAY} times a day. New data makes little difference within a day.`)
    const id = await unscopedPrisma.$transaction(async (tx) => {
      const made = await queueRun(actor.orgId, actor.userId, tx)
      if (made) await audit(tx, actor, { action: AUDIT_ACTIONS.forecastStarted, entity: "forecast", entityId: made })
      return made
    }).catch((e) => { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null; throw e }) // somebody else was a moment faster
    if (id) after(() => workOn(id))
    return "The forecasts are being made. This can take a minute"
  })
}

const scenarioInput = z.object({ forecastId: z.string().max(40), name: z.string().trim().min(1, "Give the scenario a name").max(60, "Use a name of at most 60 characters"), assumptions: assumptionsSchema })

export async function saveScenario(orgSlug: string, input: { forecastId: string; name: string; assumptions: Assumptions }): Promise<RunResult> {
  return run(orgSlug, "forecast-scenario", async (actor) => {
    allowed(actor, "forecasting.scenario.run")
    const { forecastId, name, assumptions } = valid(scenarioInput, input)
    // Read again on the server: the browser only says which forecast, never its numbers
    const f = await openForecast(await loadWho(actor, {}), forecastId).catch(() => null)
    if (!f?.result || f.metric !== "headcount") throw new UserError("This forecast no longer exists. Open the page again.")
    if ((await unscopedPrisma.forecastScenario.count({ where: { orgId: actor.orgId, scope: f.scope } })) >= MAX_SCENARIOS) throw new UserError(`There are ${MAX_SCENARIOS} scenarios already. Delete one first.`)
    const { ahead, extra } = f.result
    await unscopedPrisma.forecastScenario.create({ data: { orgId: actor.orgId, scope: f.scope, name, assumptions, base: { days: ahead.map((a) => a.day), forecast: ahead.map((a) => a.value), left: extra?.left ?? [] }, createdById: actor.userId } })
    return "Saved"
  })
}

const moreInput = z.object({ department: z.string().max(80).optional(), metric: z.string().max(40).optional(), status: z.string().max(20).optional(), skip: z.number().int().min(0).max(10_000) })
/** The next few runs of the forecast history, with the same choices as the page. */
export async function moreHistory(orgSlug: string, input: { department?: string; metric?: string; status?: string; skip: number }): Promise<HistoryPage | { error: string }> {
  const asked = moreInput.safeParse(input)
  if (!asked.success) return { error: "Could not load more. Open the page again." }
  try {
    const actor = await requireActor(orgSlug)
    return await history(await loadWho(actor, { department: asked.data.department }), asked.data)
  } catch (e) {
    unstable_rethrow(e)
    return { error: "Could not load more. Try again." }
  }
}

/** By the person who saved it, or a Super Admin. */
export async function deleteScenario(orgSlug: string, id: string): Promise<RunResult> {
  return run(orgSlug, "forecast-scenario", async (actor) => {
    allowed(actor, "forecasting.scenario.run")
    const r = await unscopedPrisma.forecastScenario.deleteMany({ where: { id: String(id), orgId: actor.orgId, ...(actor.role === "SUPER_ADMIN" ? {} : { createdById: actor.userId }) } })
    if (!r.count) throw new UserError("Only the person who saved it or a Super Admin can delete it")
    return "Deleted"
  })
}
