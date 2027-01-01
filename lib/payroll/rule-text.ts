import { rupees } from "./format"
import { D } from "./money"
import { RULE_VALUES, type RuleCode, type RuleValue, type TaxRegimeRule } from "./rules"

const pct = (rate: string) => `${D(rate).times(100).toString()}%`

/** A legal rule in words, so the person who confirms it sees every value. */
export function ruleFacts(code: string, value: unknown): string[] {
  if (!(code in RULE_VALUES)) return []
  const parsed = RULE_VALUES[code as RuleCode].safeParse(value)
  if (!parsed.success) return ["This rule cannot be read"]
  const tiers = <T extends { upTo: string | null }>(rows: T[], say: (r: T) => string) => rows.map((r) => `${r.upTo === null ? "above" : `up to ${rupees(r.upTo)}`}: ${say(r)}`).join(", ")
  if (code === "EPF") {
    const v = parsed.data as RuleValue<"EPF">
    return [`Wage ceiling ${rupees(v.ceiling)}`, `Employee ${pct(v.employeeRate)}`, `Employer ${pct(v.employerRate)}, of which pension ${pct(v.pensionRate)}`, `Insurance ${pct(v.insuranceRate)}, administration ${pct(v.adminRate)}`]
  }
  if (code === "ESI") {
    const v = parsed.data as RuleValue<"ESI">
    return [`Employee ${pct(v.employeeRate)}, employer ${pct(v.employerRate)}`, `Wage limit ${rupees(v.wageLimit)}, with a disability ${rupees(v.wageLimitDisability)}`, `No employee share up to ${rupees(v.noEmployeeShareUpToDaily)} a day`]
  }
  if (code === "PT") {
    const v = parsed.data as RuleValue<"PT">, say = (r: { amount: string; february?: string }) => rupees(r.amount) + (r.february ? ` (February ${rupees(r.february)})` : "")
    return [`Men, a month: ${tiers(v.male, say)}`, `Women, a month: ${tiers(v.female, say)}`]
  }
  if (code === "LWF") return [tiers((parsed.data as RuleValue<"LWF">).bands, (r) => `employee ${rupees(r.employee)}, employer ${rupees(r.employer)}`)]
  if (code === "SAVINGS") {
    const v = parsed.data as RuleValue<"SAVINGS">
    return [
      `Investments with the own Provident Fund: up to ${rupees(v.investments)} a year`, `Own payment to NPS: up to ${rupees(v.nps)} more`,
      `Health insurance, own family and parents each: up to ${rupees(v.health)}, or ${rupees(v.healthSenior)} with a person of 60 years or more`, `Interest on the loan of the own home: up to ${rupees(v.homeLoan)}`,
      `HRA: the lowest of the HRA received, the rent less ${pct(v.hra.rentAbove)} of basic, and ${pct(v.hra.rateCities)} of basic (${v.hra.cities.join(", ")}) or ${pct(v.hra.rateOther)} (other places)`,
      "All of this only in the old regime",
    ]
  }
  if (code === "GRATUITY") {
    const v = parsed.data as RuleValue<"GRATUITY">
    return [
      `${v.daysPerYear} days of wages for each year, with ${v.monthDays} days in a month, up to ${rupees(v.limit)}`, `After ${v.minYears} years, for a fixed term after ${v.fixedTermYears}, and after death or disability without a minimum`,
      `A rest of more than ${v.roundUpMonths} months counts as a full year`,
    ]
  }
  const v = parsed.data as RuleValue<"TDS">
  const regime = (name: string, r: TaxRegimeRule) => [
    `${name}: ${tiers(r.slabs, (s) => pct(s.rate))}`,
    `${name}: standard deduction ${rupees(r.standardDeduction)}, rebate up to ${rupees(r.rebate.most)} for income up to ${rupees(r.rebate.incomeUpTo)}${r.rebate.nearLimit ? ". Just above, the tax is not more than the income above" : ""}`,
    `${name}: surcharge ${r.surcharge.map((s) => `${pct(s.rate)} above ${rupees(s.above)}`).join(", ")}${r.underAge ? `. For people under ${r.underAge}` : ""}`,
  ]
  return [...regime("New regime", v.new), ...regime("Old regime", v.old), `Cess ${pct(v.cess)}`]
}
