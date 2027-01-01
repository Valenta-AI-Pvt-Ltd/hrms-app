"use server"

import { notifyEmployee, notifyPeople } from "@/lib/notify"
import * as input from "@/lib/payroll/inputs"
import { removeFile } from "@/lib/storage"
import * as declarations from "@/server/payroll/declarations"
import { payrollAction, type PayrollResult } from "@/server/payroll/guard"
import { monthName } from "@/server/payroll/months"
import * as payslips from "@/server/payroll/payslips"

// A notice never has an amount.
export async function publishPayslips(orgSlug: string, d: unknown): Promise<PayrollResult> {
  const after: (() => Promise<void>)[] = []
  const r = await payrollAction(orgSlug, "publishPayslips", input.publishInput, d, async (c, v) => {
    const { message, data } = await payslips.publishPayslips(c, v), { orgId } = c.actor
    after.push(() => notifyPeople({ orgId, employeeIds: data.employeeIds, type: "payroll", title: `Your payslip of ${monthName(data.month)} is ready`, body: "Open My pay to see it.", link: `/${c.actor.orgSlug}/my-pay` }))
    return { message }
  }, 20_000)
  if (r.ok) for (const f of after) await f()
  return r
}

export async function saveMyDeclaration(orgSlug: string, d: unknown): Promise<PayrollResult> {
  let files: string[] = []
  const r = await payrollAction(orgSlug, "saveMyDeclaration", input.declarationInput, d, async (c, v) => { const { message, ...x } = await declarations.saveMyDeclaration(c, v); files = x.files; return { message } })
  if (r.ok) for (const f of files) await removeFile(f).catch(() => console.error("[payroll] a removed proof is still in the storage"))
  return r
}

export async function decideTaxItem(orgSlug: string, d: unknown): Promise<PayrollResult> {
  const after: (() => Promise<void>)[] = []
  const r = await payrollAction(orgSlug, "decideItem", input.decideItemInput, d, async (c, v) => {
    const { message, data } = await declarations.decideItem(c, v)
    if (!data.all) after.push(() => notifyEmployee({ orgId: c.actor.orgId, employeeId: data.employeeId, type: "payroll", title: "HR did not accept all of a tax saving", body: `${data.section}. Open My pay to see the reason.`, link: `/${c.actor.orgSlug}/my-pay/tax` }))
    return { message }
  })
  if (r.ok) for (const f of after) await f()
  return r
}

export async function savePreviousIncome(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "savePreviousIncome", input.previousIncomeInput, d, declarations.savePreviousIncome)
}
