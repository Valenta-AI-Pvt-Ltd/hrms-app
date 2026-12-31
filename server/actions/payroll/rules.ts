"use server"

import { z } from "zod"
import { payrollAction, type PayrollResult } from "@/server/payroll/guard"
import * as service from "@/server/payroll/rules"

const check = z.object({
  ruleId: z.string().min(1).max(100),
  checkedBy: z.string().trim().min(3, "Enter the name of the payroll adviser").max(120),
  note: z.string().trim().max(500).optional(),
})

/** Super Admin: the payroll adviser has confirmed this legal rule. */
export async function confirmPayrollRule(orgSlug: string, input: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "checkRule", check, input, service.checkRule)
}
