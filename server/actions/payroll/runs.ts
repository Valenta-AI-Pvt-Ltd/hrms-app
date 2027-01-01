"use server"

import type { z, ZodType } from "zod"
import { notifyHr, notifyUser } from "@/lib/notify"
import * as input from "@/lib/payroll/inputs"
import { unpaidDaysFor } from "@/server/loss-of-pay"
import * as decisions from "@/server/payroll/decisions"
import { payrollAction, payrollRead, type PayrollContext, type PayrollResult } from "@/server/payroll/guard"
import { workSoon } from "@/server/payroll/jobs"
import { monthName } from "@/server/payroll/months"
import * as runs from "@/server/payroll/runs"

export async function calculatePayroll(orgSlug: string, d: unknown): Promise<PayrollResult<{ runId: string }>> {
  let orgId = ""
  const r = await payrollAction(orgSlug, "calculateRun", input.calculateInput, d, (c, v) => { orgId = c.actor.orgId; return runs.startCalculation(c, v) }, 20_000)
  if (r.ok) workSoon(orgId) // only after the jobs are saved
  return r
}
export async function openRunPerson(orgSlug: string, d: unknown): Promise<PayrollResult<runs.RunPerson>> {
  return payrollAction(orgSlug, "getRunPerson", input.runPersonInput, d, runs.getRunPerson)
}
export async function comparePayroll(orgSlug: string, d: unknown): Promise<PayrollResult<runs.Compared>> {
  return payrollAction(orgSlug, "compareRun", input.compareInput, d, runs.compareRun, 20_000)
}
export async function acceptPayrollWarning(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "acceptWarning", input.acceptInput, d, runs.acceptWarning)
}

// ---- Decisions

/** Read before the decision, because the leave module works outside its transaction. Null: the decision itself says what is wrong. */
async function daysNow(orgSlug: string, d: unknown) {
  try {
    const { runId } = input.lockInput.parse(d), { orgId, month, only } = await payrollRead(orgSlug, "getRun", (c) => decisions.peopleOfRun(c, runId))
    return await unpaidDaysFor(orgId, month, only)
  } catch { return null }
}
const LONG = 30_000

type Tell = { to: "admins" | "approvers" | "preparer"; title: string }
/** Runs a decision, then tells the people concerned. A notice never has an amount. */
async function decide<I extends { reason?: string }>(orgSlug: string, op: "submitRun" | "decideRun" | "lockRun" | "unlockRun", schema: ZodType<I>, d: unknown, work: (c: PayrollContext, v: I) => ReturnType<typeof decisions.lockRun>, tell: (v: I, what: string) => Tell | null): Promise<PayrollResult> {
  const after: (() => Promise<void>)[] = []
  const r = await payrollAction(orgSlug, op, schema, d, async (c, v) => {
    const { message, data } = await work(c, v), s = data.settlement, t = tell(v, s ? `final settlement of ${s.name}` : `payroll of ${monthName(data.month)}`), { orgId, userId } = c.actor
    const notice = t && { orgId, type: "payroll", title: t.title, body: v.reason ? `Reason: ${v.reason}` : s ? "Open the settlement to see it." : "Open the calculated salaries to see it.", link: `/${c.actor.orgSlug}/payroll/${s ? `leavers/${s.employeeId}` : `months/${data.month}/run`}` }
    if (notice && t.to !== "preparer") after.push(() => notifyHr({ ...notice, exceptUserId: userId, roles: t.to === "approvers" ? ["SUPER_ADMIN"] : ["SUPER_ADMIN", "HR_ADMIN"] }))
    if (notice && t.to === "preparer" && data.preparedById !== userId) after.push(() => notifyUser({ ...notice, userId: data.preparedById }))
    return { message }
  }, LONG)
  if (r.ok) for (const f of after) await f()
  return r
}

export async function submitPayroll(orgSlug: string, d: unknown): Promise<PayrollResult> {
  const days = await daysNow(orgSlug, d)
  return decide(orgSlug, "submitRun", input.submitInput as ZodType<z.infer<typeof input.submitInput> & { reason?: string }>, d, (c, v) => decisions.submitRun(c, v, days), (v, m) => v.submit ? { to: "approvers", title: `The ${m} waits for approval` } : null)
}
export async function decidePayroll(orgSlug: string, d: unknown): Promise<PayrollResult> {
  const days = await daysNow(orgSlug, d)
  return decide(orgSlug, "decideRun", input.decideRunInput, d, (c, v) => decisions.decideRun(c, v, days), (v, m) => ({ to: "preparer", title: `The ${m} was ${v.approve ? "approved" : "sent back"}` }))
}
export async function lockPayroll(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return decide(orgSlug, "lockRun", input.lockInput as ZodType<z.infer<typeof input.lockInput> & { reason?: string }>, d, decisions.lockRun, () => null)
}
export async function unlockPayroll(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return decide(orgSlug, "unlockRun", input.unlockInput, d, decisions.unlockRun, (_, m) => ({ to: "admins", title: `The ${m} was unlocked` }))
}
