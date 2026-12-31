"use server"

import { z } from "zod"
import { notifyEmployee, notifyHr } from "@/lib/notify"
import * as input from "@/lib/payroll/inputs"
import type { Operation } from "@/lib/payroll/operations"
import * as claims from "@/server/payroll/claims"
import { payrollAction, type PayrollContext, type PayrollResult } from "@/server/payroll/guard"
import * as loans from "@/server/payroll/loans"

// A notice never has an amount.
/** Runs the change, then tells somebody about it after it is saved. */
async function thenTell<I, T>(orgSlug: string, op: Operation, schema: z.ZodType<I>, d: unknown, work: (c: PayrollContext, v: I) => Promise<{ message: string; data?: T }>, tell: (a: PayrollContext["actor"], v: I, data: T) => Promise<void>): Promise<PayrollResult> {
  const after: (() => Promise<void>)[] = []
  const r = await payrollAction(orgSlug, op, schema, d, async (c, v) => {
    const { message, data } = await work(c, v)
    after.push(() => tell(c.actor, v, data as T))
    return { message }
  })
  if (r.ok) for (const f of after) await f()
  return r
}
const ADMINS = ["SUPER_ADMIN" as const, "HR_ADMIN" as const]
const word = (k: "LOAN" | "ADVANCE") => (k === "LOAN" ? "loan" : "salary advance")

export async function addClaimTypes(orgSlug: string): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveComponent", z.object({}), {}, claims.addClaimTypes)
}
export async function withdrawClaim(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "withdrawClaim", input.claimIdInput, d, claims.withdrawClaim)
}
export async function decideClaim(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return thenTell(orgSlug, "decideClaim", input.decideClaimInput, d, claims.decideClaim, (a, v, x: { employeeId: string }) =>
    notifyEmployee({ orgId: a.orgId, employeeId: x.employeeId, type: "payroll", title: v.approve ? "Your claim is approved" : "Your claim is not approved", body: v.approve ? "It is paid with a coming salary." : "Open My pay to see the reason.", link: `/${a.orgSlug}/my-pay/claims` }))
}
export async function sendClaims(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "sendToPayroll", input.sendClaimsInput, d, claims.sendToPayroll, 20_000)
}

const asked = (kind: "LOAN" | "ADVANCE") => (a: PayrollContext["actor"]) =>
  notifyHr({ orgId: a.orgId, exceptUserId: a.userId, roles: ADMINS, type: "payroll", title: `A request for a ${word(kind)}`, body: "It waits for your decision.", link: `/${a.orgSlug}/payroll/loans` })
export async function requestLoan(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return thenTell(orgSlug, "requestLoan", input.loanInput, d, loans.requestLoan, asked("LOAN"))
}
export async function requestAdvance(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return thenTell(orgSlug, "requestAdvance", input.advanceInput, d, loans.requestAdvance, asked("ADVANCE"))
}
export async function withdrawLoan(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "withdrawLoan", input.loanIdInput, d, loans.withdrawLoan)
}
type Told = { employeeId: string; kind: "LOAN" | "ADVANCE" }
const decided = (a: PayrollContext["actor"], v: { approve: boolean }, x: Told) =>
  notifyEmployee({ orgId: a.orgId, employeeId: x.employeeId, type: "payroll", title: `Your ${word(x.kind)} is ${v.approve ? "approved" : "not approved"}`, body: v.approve ? "Open My pay to see the instalments." : "Open My pay to see the reason.", link: `/${a.orgSlug}/my-pay/loans` })
export async function decideLoan(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return thenTell(orgSlug, "decideLoan", input.decideLoanInput, d, (c, v) => loans.decideLoan(c, "LOAN", v), decided)
}
export async function decideAdvance(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return thenTell(orgSlug, "decideAdvance", input.decideLoanInput, d, (c, v) => loans.decideLoan(c, "ADVANCE", v), decided)
}
export async function changeLoan(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return thenTell(orgSlug, "changeLoan", input.changeLoanInput, d, loans.changeLoan, (a, _v, x: Told) =>
    notifyEmployee({ orgId: a.orgId, employeeId: x.employeeId, type: "payroll", title: `Your ${word(x.kind)} was changed`, body: "Open My pay to see the instalments.", link: `/${a.orgSlug}/my-pay/loans` }))
}
