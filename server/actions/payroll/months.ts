"use server"

import { z } from "zod"
import * as input from "@/lib/payroll/inputs"
import { payrollAction, type PayrollResult } from "@/server/payroll/guard"
import * as months from "@/server/payroll/months"

export async function openPayrollMonth(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "openPeriod", input.periodInput, d, months.openPeriod)
}
export async function closePayrollInputs(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "closeInputs", input.closeInput, d, months.closeInputs)
}
export async function addOneTimeComponents(orgSlug: string): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveComponent", z.object({}), {}, months.addUsualComponents)
}
export async function savePayrollInput(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveInput", input.monthInput, d, months.saveInput)
}
export async function removePayrollInput(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "removeInput", input.removeInput, d, months.removeInput)
}
export async function importPayrollInputs(orgSlug: string, d: unknown): Promise<PayrollResult<{ errors: { row: number; message: string }[]; lines: months.MonthImportLine[]; saved: number }>> {
  return payrollAction(orgSlug, "importInputs", input.importMonthInput, d, months.importInputs, 60_000)
}
