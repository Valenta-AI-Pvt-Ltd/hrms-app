import type { SalaryComponentKind } from "@prisma/client"
import { addDays, addMonths, ageOn, dayIn, dayNumber, monthOf } from "./dates"
import { D, least, paisa, rupee, sum, text, type Money } from "./money"
import type { RuleValue } from "./rules"
import type { MonthLine } from "./salary"
import { statutoryWages } from "./statutory"

/** The last payment to a person who leaves. Nothing here reads the database. */
export const GRATUITY_CASES = ["USUAL", "FIXED_TERM", "DEATH_OR_DISABILITY"] as const
export type GratuityCase = (typeof GRATUITY_CASES)[number]
/** Parts of a settlement that payroll makes itself. OUTSIDE: they are no wages for PF and ESI */
export const SETTLEMENT_PARTS = [
  { code: "NOTICE_PAY", name: "Notice pay", kind: "EARNING", taxable: true }, { code: "NOTICE_RECOVERY", name: "Notice not served", kind: "DEDUCTION", taxable: false },
  { code: "LEAVE_ENCASHMENT", name: "Leave paid out", kind: "EARNING", taxable: true }, { code: "GRATUITY", name: "Gratuity", kind: "EARNING", taxable: false },
] as const satisfies { code: string; name: string; kind: SalaryComponentKind; taxable: boolean }[]
export type PartCode = (typeof SETTLEMENT_PARTS)[number]["code"]
export type SettlementPart = { code: PartCode; amount: Money; trace: Record<string, unknown> }

/** The day when a number of whole months is complete */
const after = (day: string, months: number) => dayIn(addMonths(monthOf(day), months), dayNumber(day))
/** Completed years up to the last day, and whether the rest is longer than some months */
export function service(joined: string, left: string, roundUpMonths: number) {
  const end = addDays(left, 1), years = end < joined ? 0 : ageOn(joined, end)
  return { years, more: after(joined, years * 12 + roundUpMonths) < end }
}
export function gratuity(p: { joined: string; left: string; wages: Money; kind: GratuityCase }, rule: RuleValue<"GRATUITY">): SettlementPart | null {
  const { years, more } = service(p.joined, p.left, rule.roundUpMonths), need = p.kind === "USUAL" ? rule.minYears : p.kind === "FIXED_TERM" ? rule.fixedTermYears : 0
  const counted = years + (more ? 1 : 0)
  if (years < need || !counted) return null
  const exact = p.wages.times(rule.daysPerYear).div(rule.monthDays).times(counted), amount = least(rupee(exact), D(rule.limit))
  return { code: "GRATUITY", amount, trace: { formula: `wages x ${rule.daysPerYear} / ${rule.monthDays} x years, up to the limit`, wages: text(p.wages), years: counted, joined: p.joined, lastDay: p.left, limit: rule.limit } }
}

/** Usual pay of one day: for notice the whole monthly pay / 30, for leave the wages / 26 */
export function dailyPay(month: MonthLine[]) {
  const all = sum(month.filter((l) => l.component.kind === "EARNING").map((l) => l.amount)), { wages } = statutoryWages(month)
  return { wages, notice: paisa(all.div(30)), leave: paisa(wages.div(26)) }
}
/** noticeDays above 0: days the person did not serve. Below 0: days that the company pays instead */
export function daysParts(d: { noticeDays: string; leaveDays: string; noticeRate: Money; leaveRate: Money }): SettlementPart[] {
  const notice = D(d.noticeDays), leave = D(d.leaveDays), of = (code: PartCode, days: Money, rate: Money): SettlementPart => ({ code, amount: paisa(days.times(rate)), trace: { formula: "days x pay of a day", days: days.toString(), payOfDay: text(rate) } })
  return [
    ...(notice.isZero() ? [] : [of(notice.gt(0) ? "NOTICE_RECOVERY" : "NOTICE_PAY", notice.abs(), d.noticeRate)]),
    ...(leave.isZero() ? [] : [of("LEAVE_ENCASHMENT", leave, d.leaveRate)]),
  ].filter((p) => !p.amount.isZero())
}

/** The second working day after the last day */
export function dueDay(left: string, isOff: (day: string) => boolean) {
  let day = left
  for (let n = 0, tries = 0; n < 2 && tries < 60; tries++) { day = addDays(day, 1); if (!isOff(day)) n++ }
  return day
}
