"use server"

import * as input from "@/lib/payroll/inputs"
import { payrollAction, type PayrollResult } from "@/server/payroll/guard"
import { workSoon } from "@/server/payroll/jobs"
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
export async function acceptPayrollWarning(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "acceptWarning", input.acceptInput, d, runs.acceptWarning)
}
