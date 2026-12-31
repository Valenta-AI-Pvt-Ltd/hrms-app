import type { PfOption } from "@prisma/client"
import { isEsiPeriodStart, monthNumber } from "./dates"
import { D, least, most, rupee, rupeeUp, sum, ZERO, type Money } from "./money"
import type { RuleValue } from "./rules"
import type { MonthLine } from "./salary"

/**
 * Wages in the meaning of the labour codes. Allowances such as HRA do not count, but what is above
 * half of the total pay is added back. otherPay is in the total, but is neither a wage nor an allowance.
 */
export function statutoryWages(lines: MonthLine[], otherPay: Money = ZERO) {
  const of = (c: "WAGE" | "EXCLUDED") => sum(lines.filter((l) => l.component.kind === "EARNING" && l.component.wageClass === c).map((l) => l.amount))
  const core = of("WAGE"), excluded = of("EXCLUDED"), total = core.plus(excluded).plus(otherPay)
  const addedBack = most(ZERO, excluded.minus(total.div(2)))
  return { wages: core.plus(addedBack), core, excluded, addedBack }
}

/** pensionMember false: the whole employer share goes to PF. */
export function providentFund(wages: Money, rule: RuleValue<"EPF">, option: PfOption, pensionMember = true) {
  if (option === "NOT_COVERED" || wages.lte(0)) return null
  const capped = least(wages, D(rule.ceiling)), base = option === "FULL_WAGES" ? wages : capped
  const employer = rupee(base.times(rule.employerRate)), pension = pensionMember ? rupee(capped.times(rule.pensionRate)) : ZERO
  return {
    base, capped, employee: rupee(base.times(rule.employeeRate)),
    pension, employer: employer.minus(pension),
    insurance: rupee(capped.times(rule.insuranceRate)), admin: rupee(base.times(rule.adminRate)),
  }
}

/**
 * Who has ESI is decided on the wages of a full month, so unpaid days do not bring anybody in.
 * Once covered, a person stays covered until the period ends in September or March.
 */
export function esiCovered(fullMonthWages: Money, month: string, rule: RuleValue<"ESI">, p: { coveredInPeriod: boolean; disability: boolean }): boolean {
  if (p.coveredInPeriod && !isEsiPeriodStart(month)) return true
  return fullMonthWages.gt(0) && fullMonthWages.lte(p.disability ? rule.wageLimitDisability : rule.wageLimit)
}
export function stateInsurance(earnedWages: Money, paidDays: Money, rule: RuleValue<"ESI">) {
  if (earnedWages.lte(0)) return null
  const low = paidDays.gt(0) && earnedWages.div(paidDays).lte(rule.noEmployeeShareUpToDaily)
  return { employee: low ? ZERO : rupeeUp(earnedWages.times(rule.employeeRate)), employer: rupeeUp(earnedWages.times(rule.employerRate)), low }
}

const band = <T extends { upTo: string | null }>(rows: T[], amount: Money): T => rows.find((r) => r.upTo === null || amount.lte(r.upTo))!

/** Null: the law's table has only men and women, so somebody must decide for this person. */
export function professionalTax(gross: Money, month: string, gender: string | null, rule: RuleValue<"PT">): Money | null {
  const g = gender?.trim().toLowerCase()
  if (g !== "male" && g !== "female") return null
  if (gross.lte(0)) return ZERO
  const row = band(rule[g], gross)
  return D(monthNumber(month) === 2 ? row.february ?? row.amount : row.amount)
}

export function welfareFund(gross: Money, rule: RuleValue<"LWF">) {
  if (gross.lte(0)) return null
  const row = band(rule.bands, gross)
  return { employee: D(row.employee), employer: D(row.employer) }
}
