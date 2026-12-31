"use server"

import { z } from "zod"
import { payrollAction, type PayrollResult } from "@/server/payroll/guard"
import * as service from "@/server/payroll/settings"

const settings = z.object({
  onePersonApproval: z.boolean(),
  changeWarningPct: z.string().regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter a percentage, such as 10 or 7.5").refine((s) => Number(s) <= 100, "Enter a percentage up to 100"),
})
const window = z.object({ kind: z.enum(["DECLARATION", "PROOF"]), opens: z.iso.date("Choose the first day"), closes: z.iso.date("Choose the last day") })
  .refine((w) => w.closes >= w.opens, { message: "The last day cannot be before the first day", path: ["closes"] })

export async function savePayrollSettings(orgSlug: string, input: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveSettings", settings, input, service.saveSettings)
}

export async function setDeclarationWindow(orgSlug: string, input: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "setWindow", window, input, service.setWindow)
}
