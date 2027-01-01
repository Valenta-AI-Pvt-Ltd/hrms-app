import { z } from "zod"
import { INDIA_STATES } from "@/lib/india-states"
import { firstDay, lastDay, monthNumber } from "./dates"

// What one legal rule looks like. Amounts and rates are text, so nothing is lost on the way.
const num = z.string().regex(/^\d+(\.\d+)?$/)
const upTo = num.nullable() // null: no upper end, only in the last row
const bands = <T extends z.ZodRawShape>(shape: T) => z.array(z.object({ upTo, ...shape })).min(1)
  .refine((rows) => rows.every((r, i) => ((r as { upTo: string | null }).upTo === null) === (i === rows.length - 1)), "Only the last row has no upper end")

const regime = z.object({
  slabs: bands({ rate: num }),
  standardDeduction: num,
  /** No tax up to this income. nearLimit: just above it, the tax is not more than the income above it */
  rebate: z.object({ incomeUpTo: num, most: num, nearLimit: z.boolean() }),
  /** From low to high */
  surcharge: z.array(z.object({ above: num, rate: num })),
  /** The slabs are only for people younger than this at the end of the tax year */
  underAge: z.number().int().optional(),
})
export const RULE_VALUES = {
  EPF: z.object({ ceiling: num, employeeRate: num, employerRate: num, pensionRate: num, insuranceRate: num, adminRate: num }),
  ESI: z.object({ employeeRate: num, employerRate: num, wageLimit: num, wageLimitDisability: num, noEmployeeShareUpToDaily: num }),
  PT: z.object({ male: bands({ amount: num, february: num.optional() }), female: bands({ amount: num, february: num.optional() }) }),
  LWF: z.object({ bands: bands({ employee: num, employer: num }) }),
  TDS: z.object({ new: regime, old: regime, cess: num }),
  /** What a person may take off the income in the old regime. Amounts are limits of a year */
  SAVINGS: z.object({
    investments: num, nps: num, health: num, healthSenior: num, homeLoan: num,
    /** HRA: the lowest of HRA received, rent less rentAbove x basic, and a share of basic that is higher in some cities */
    hra: z.object({ rentAbove: num, rateCities: num, rateOther: num, cities: z.array(z.string().min(1)).min(1) }),
  }),
  /** daysPerYear / monthDays x wages x years. A rest longer than roundUpMonths counts as a year */
  GRATUITY: z.object({ daysPerYear: num, monthDays: num, minYears: z.number().int(), fixedTermYears: z.number().int(), roundUpMonths: z.number().int(), limit: num }),
}
export type RuleCode = keyof typeof RULE_VALUES
export type RuleValue<C extends RuleCode> = z.infer<(typeof RULE_VALUES)[C]>
export type TaxRegimeRule = z.infer<typeof regime>

/** A row of statutory_rules. checked: this company's adviser has confirmed it. */
export type RuleRow = { id: string; code: string; state: string | null; from: string; to: string | null; value: unknown; checked: boolean }
export type Picked<C extends RuleCode> = { id: string; value: RuleValue<C> }

export const RULE_NAMES: Record<RuleCode, string> = { EPF: "Provident Fund", ESI: "State insurance (ESI)", PT: "Professional Tax", LWF: "Labour welfare fund", TDS: "Income tax", SAVINGS: "Tax savings (old regime)", GRATUITY: "Gratuity" }

/** The months with a labour welfare fund payment. It is known before the amounts are, so a missing amount stops the run. */
export const LWF_MONTHS: Record<string, number[]> = { MH: [6, 12] }
export const needsLwf = (state: string, month: string) => !!LWF_MONTHS[state]?.includes(monthNumber(month))

export class RuleError extends Error {
  constructor(readonly code: "RULE_MISSING" | "RULE_NOT_CHECKED" | "RULE_CHANGES_IN_MONTH", message: string) { super(message) }
}

/** The one rule for a month. Never guesses: a missing, unconfirmed or changing rule is an error. */
export function pickRule<C extends RuleCode>(rows: RuleRow[], code: C, state: string | null, month: string): Picked<C> {
  const on = (day: string) => rows.find((r) => r.code === code && r.state === state && r.from <= day && (r.to === null || r.to >= day))
  const first = on(firstDay(month)), last = on(lastDay(month))
  const name = RULE_NAMES[code] + (state ? ` for ${INDIA_STATES[state] ?? state}` : "")
  // Two rules in one month: which one applies is a legal question
  if (first && last && first.id !== last.id) throw new RuleError("RULE_CHANGES_IN_MONTH", `The rule changes during this month: ${name}`)
  if (!first || !last) throw new RuleError("RULE_MISSING", `There is no rule for this month: ${name}`)
  if (!last.checked) throw new RuleError("RULE_NOT_CHECKED", `Your payroll adviser has not confirmed this rule: ${name}`)
  return { id: last.id, value: RULE_VALUES[code].parse(last.value) as RuleValue<C> }
}
