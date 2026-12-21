"use server"

import { z } from "zod"
import { requireActor } from "@/lib/access"
import { UserError } from "@/lib/employee-edit"
import { MAX_ADJUST, MAX_ADJUST_REASON } from "@/lib/loss-of-pay"
import { addLopAdjustment, lopDays, removeLopAdjustment, type LopDayRow } from "@/server/loss-of-pay"
import { run, valid, type RunResult } from "@/server/run"
import type { LopLine } from "@/lib/loss-of-pay"

const id = z.string().min(1).max(100)
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month")
const adjustment = z.object({
  employeeId: id,
  month,
  days: z.number().finite().refine((n) => n !== 0 && Math.abs(n) <= MAX_ADJUST && Number.isInteger(n * 2), `Enter whole or half days, up to ${MAX_ADJUST}, above or below 0`),
  reason: z.string().trim().min(3, "Write the reason").max(MAX_ADJUST_REASON, `The reason can be up to ${MAX_ADJUST_REASON} characters`),
})

/** HR: add loss of pay days (above 0) or give days back (below 0) for one person's month. */
export async function adjustLop(orgSlug: string, input: unknown): Promise<RunResult> {
  return run(orgSlug, "loss-of-pay", (actor) => addLopAdjustment(actor, valid(adjustment, input)))
}

export async function undoLopAdjustment(orgSlug: string, adjustmentId: string): Promise<RunResult> {
  return run(orgSlug, "loss-of-pay", (actor) => removeLopAdjustment(actor, valid(id, adjustmentId)))
}

/** The days that are not paid, for one person's month. */
export async function lopDetail(orgSlug: string, employeeId: string, forMonth: string): Promise<{ ok: true; line: LopLine; days: LopDayRow[] } | { ok: false; message: string }> {
  try {
    const actor = await requireActor(orgSlug)
    const r = await lopDays(actor, valid(id, employeeId), valid(month, forMonth))
    return r ? { ok: true, ...r } : { ok: false, message: "Nothing to show for this month" }
  } catch (e) {
    return { ok: false, message: e instanceof UserError ? e.message : "Could not load the days. Try again." }
  }
}
