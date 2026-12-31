"use server"

import { notifyHr, notifyUser } from "@/lib/notify"
import * as input from "@/lib/payroll/inputs"
import * as accounts from "@/server/payroll/accounts"
import { payrollAction, type PayrollResult } from "@/server/payroll/guard"
import * as payments from "@/server/payroll/payments"
import * as returns from "@/server/payroll/returns"

const LONG = 30_000

export async function saveBankAccount(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveBankAccount", input.bankAccountInput, d, payments.saveBankAccount)
}
// Notices never have an amount
export async function createBatch(orgSlug: string, d: unknown): Promise<PayrollResult> {
  let tell: (() => Promise<void>) | null = null
  const r = await payrollAction(orgSlug, "createBatch", input.batchInput, d, async (c, v) => {
    const { message, data } = await payments.createBatch(c, v), { orgId, userId, orgSlug: slug } = c.actor
    tell = () => notifyHr({ orgId, type: "payroll", title: `A bank payment waits for your release: ${data.title}`, body: "Check the people and the accounts, then release it.", link: `/${slug}/payroll/payments/${data.runId}`, exceptUserId: userId, roles: ["SUPER_ADMIN", "HR_ADMIN"] })
    return { message }
  }, LONG)
  if (r.ok) await (tell as (() => Promise<void>) | null)?.()
  return r
}
export async function releaseBatch(orgSlug: string, d: unknown): Promise<PayrollResult> {
  let tell: (() => Promise<void>) | null = null
  const r = await payrollAction(orgSlug, "releaseBatch", input.batchIdInput, d, async (c, v) => {
    const { message, data } = await payments.releaseBatch(c, v), { orgId, userId, orgSlug: slug } = c.actor
    if (data.createdById !== userId) tell = () => notifyUser({ orgId, type: "payroll", title: `The bank payment is released: ${data.title}`, body: "Download the file and give it to the bank.", link: `/${slug}/payroll/payments/${data.runId}`, userId: data.createdById })
    return { message }
  }, LONG)
  if (r.ok) await (tell as (() => Promise<void>) | null)?.()
  return r
}
export async function removeBatch(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "removeBatch", input.batchIdInput, d, payments.removeBatch, LONG)
}
export async function recordResult(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "recordResult", input.resultInput, d, payments.recordResult, LONG)
}
export async function holdSalary(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "holdSalary", input.holdInput, d, payments.holdSalary)
}

export async function saveRegistration(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveRegistration", input.registrationInput, d, returns.saveRegistration)
}
export async function markFiled(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "markFiled", input.filedInput, d, returns.markFiled)
}

export async function saveMapping(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveMapping", input.mappingInput, d, accounts.saveMapping, LONG)
}
export async function createJournal(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "createJournal", input.journalInput, d, accounts.createJournal, LONG)
}
