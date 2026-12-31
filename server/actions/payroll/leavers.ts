"use server"

import * as input from "@/lib/payroll/inputs"
import * as arrears from "@/server/payroll/arrears"
import { payrollAction, payrollRead, type PayrollResult } from "@/server/payroll/guard"
import * as settlements from "@/server/payroll/settlements"

const LONG = 30_000

/** The leave module works outside the transaction of payroll. An error here comes again from the action itself, with its message. */
async function daysFor(orgSlug: string, d: unknown, ids: string[] | null): Promise<arrears.DaysOf> {
  try {
    const v = input.previewArrearsInput.pick({ periodId: true, fromMonth: true }).parse(d)
    const { orgId, months } = await payrollRead(orgSlug, "previewArrears", (c) => arrears.arrearMonths(c, v, !ids))
    return await arrears.daysOf(orgId, months, ids)
  } catch { return new Map() }
}
export async function previewArrears(orgSlug: string, d: unknown): Promise<PayrollResult<arrears.ArrearsPreview>> {
  const v = input.previewArrearsInput.safeParse(d), days = v.success ? await daysFor(orgSlug, d, v.data.employeeId ? [v.data.employeeId] : null) : new Map()
  return payrollAction(orgSlug, "previewArrears", input.previewArrearsInput, d, (c, x) => arrears.previewArrears(c, x, days), LONG)
}
export async function createArrears(orgSlug: string, d: unknown): Promise<PayrollResult> {
  const v = input.arrearsInput.safeParse(d), days = v.success ? await daysFor(orgSlug, d, v.data.employeeIds) : new Map()
  return payrollAction(orgSlug, "createArrears", input.arrearsInput, d, (c, x) => arrears.createArrears(c, x, days), LONG)
}
export async function cancelArrears(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "cancelArrears", input.cancelArrearsInput, d, arrears.cancelArrears)
}

export async function prepareSettlement(orgSlug: string, d: unknown): Promise<PayrollResult> {
  let days: arrears.DaysOf = new Map(), due = ""
  const v = input.settlementInput.safeParse(d)
  if (v.success) try {
    const m = await payrollRead(orgSlug, "listSettlements", (c) => settlements.settlementMonths(c, v.data.employeeId))
    days = await arrears.daysOf(m.orgId, m.months, [v.data.employeeId]); [due] = await settlements.dueDays(m.orgId, [{ lastDay: m.last, locationId: m.locationId }])
  } catch (e) { console.error("[payroll] settlement", e instanceof Error ? e.name : "error") }
  return payrollAction(orgSlug, "prepareSettlement", input.settlementInput, d, (c, x) => settlements.prepareSettlement(c, x, days, due), LONG)
}
export async function cancelSettlement(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "cancelSettlement", input.cancelSettlementInput, d, settlements.cancelSettlement)
}
