"use server"

import { z } from "zod"
import { notifyHr } from "@/lib/notify"
import { payrollAction, type PayrollResult } from "@/server/payroll/guard"
import * as service from "@/server/payroll/settings"

const few = (least: string) => z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/, `Enter a number, such as ${least}`).refine((s) => Number(s) > 0, "Enter a number above 0").nullable().optional()
const settings = z.object({
  onePersonApproval: z.boolean(),
  changeWarningPct: z.string().regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter a percentage, such as 10 or 7.5").refine((s) => Number(s) <= 100, "Enter a percentage up to 100"),
  overtimeHours: few("8").refine((s) => !s || Number(s) <= 24, "A day has 24 hours"), overtimeTimes: few("2"),
}).refine((s) => !s.overtimeHours === !s.overtimeTimes, { message: "Enter both overtime values, or none", path: ["overtimeTimes"] })
const window = z.object({ kind: z.enum(["DECLARATION", "PROOF"]), opens: z.iso.date("Choose the first day"), closes: z.iso.date("Choose the last day") })
  .refine((w) => w.closes >= w.opens, { message: "The last day cannot be before the first day", path: ["closes"] })

export async function savePayrollSettings(orgSlug: string, input: unknown): Promise<PayrollResult> {
  const r = await payrollAction(orgSlug, "saveSettings", settings, input, service.saveSettings)
  if (!r.ok) return r
  if (r.data?.switched) {
    const { onePerson, orgId, orgSlug: slug, userId } = r.data
    // The rule protects the payments, so everybody who relies on it must know
    await notifyHr({ orgId, exceptUserId: userId, roles: ["SUPER_ADMIN", "HR_ADMIN"], type: "payroll", title: onePerson ? "One person may now prepare and approve payroll" : "Payroll needs two people again", body: "A Super Admin changed this in the payroll settings.", link: `/${slug}/payroll/settings` })
  }
  return { ok: true, message: r.message }
}

export async function setDeclarationWindow(orgSlug: string, input: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "setWindow", window, input, service.setWindow)
}
