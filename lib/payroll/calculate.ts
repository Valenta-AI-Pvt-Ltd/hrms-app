import type { PfOption, SalaryComponentKind, TaxRegime } from "@prisma/client"
import { addMonths, ageOn, daysFromTo, daysIn, firstDay, lastDay, monthOf, taxYearEnd } from "./dates"
import { D, least, most, paisa, rupee, rupeeDown, sum, text, ZERO, type Money } from "./money"
import { needsLwf, pickRule, RuleError, type Picked, type RuleCode, type RuleRow } from "./rules"
import { earnedLines, overtimeAmount, splitMonth, type Component, type DaysInput, type MonthLine } from "./salary"
import { esiCovered, professionalTax, providentFund, stateInsurance, statutoryWages, welfareFund } from "./statutory"
import { exemptions, type Savings } from "./savings"
import { monthTax, yearTax } from "./tax"

/** One-time things: bonus, overtime hours, a claim, another deduction. Either an amount or hours. */
export type Extra = { inputId: string; component: Component; amount?: string; hours?: string; forMonth?: string }
/** interestLeft: interest of a coming month that a person who leaves does not pay */
export type Recovery = { loanInstalmentId: string; code: string; name: string; amount: string; interestLeft?: string }

export type PersonInput = DaysInput & {
  extras: Extra[]
  /** Loan and advance instalments, the oldest first */
  recoveries: Recovery[]
  /** A final settlement. salaryPaid: the monthly payroll paid the last month already, so only the other parts are left */
  settlement?: { salaryPaid: boolean }
  overtime?: { hoursPerDay: string; times: string }
  pfOption: PfOption
  pensionMember: boolean
  /** coveredInPeriod: had ESI in an earlier month since the last 1 April or 1 October */
  esi: { coveredInPeriod: boolean; disability: boolean }
  /** Code of the state of work, for example MH */
  state: string | null
  gender: string | null
  birthDate: string | null
  hasPan: boolean
  tax: {
    regime: TaxRegime
    /** From the declaration. Only for the old regime */
    savings?: Savings
    /** Taxable pay and tax of this tax year before this month, also from an earlier employer. Before the standard deduction */
    paidBefore: string
    taxBefore: string
  }
}

type Trace = Record<string, unknown>
export type ResultLine = { code: string; name: string; kind: SalaryComponentKind; amount: Money; forMonth: string; trace: Trace; ruleId?: string; inputId?: string; loanInstalmentId?: string }
export type Issue = { level: "BLOCKING" | "WARNING"; code: string; message: string }
export type Result = {
  /** False: a blocking problem, and there are no lines */
  ok: boolean
  issues: Issue[]
  lines: ResultLine[]
  daysInMonth: Money; paidDays: Money; unpaidDays: Money
  gross: Money; deductions: Money; reimbursements: Money; net: Money; employerCost: Money
  /** For the tax ledger */
  taxablePay: Money; incomeTax: Money
  /** Tax of the whole year, and the income it is on. Null when there is no result */
  year: { income: Money; tax: Money; savings: Money } | null
  esiCovered: boolean
  /** What could not be recovered and moves to the next month */
  moved: { loanInstalmentId: string; amount: Money }[]
}

/** The salary of one person for one month. The same input and rules always give the same result. */
export function calculate(i: PersonInput, rows: RuleRow[]): Result {
  const issues: Issue[] = []
  const block = (code: string, message: string) => { issues.push({ level: "BLOCKING", code, message }) }
  const warn = (code: string, message: string) => { issues.push({ level: "WARNING", code, message }) }
  const rule = <C extends RuleCode>(code: C, state: string | null = null): Picked<C> | null => {
    try { return pickRule(rows, code, state, i.month) } catch (e) {
      if (!(e instanceof RuleError)) throw e
      block(e.code, e.message)
      return null
    }
  }
  const days = splitMonth(i), rest = !!i.settlement?.salaryPaid
  const stop = (): Result => ({
    ok: false, issues, lines: [], daysInMonth: days.basis, paidDays: ZERO, unpaidDays: ZERO, gross: ZERO, deductions: ZERO, reimbursements: ZERO, net: ZERO,
    employerCost: ZERO, taxablePay: ZERO, incomeTax: ZERO, year: null, esiCovered: false, moved: [],
  })

  // 1. Everything that stops the calculation is collected first, so HR sees all of it at once
  if (days.noSalaryFrom) block("NO_SALARY", `There is no approved salary from ${days.noSalaryFrom}`)
  else if (!days.parts.length) block("NOT_EMPLOYED", "The person does not work here in this month")
  if (days.basis.lte(0)) block("NO_WORKING_DAYS", "The month has no working days")
  if (!i.state) block("NO_STATE", "The state of work is missing")
  if (days.tooManyUnpaid) warn("UNPAID_DAYS", "Some unpaid days or corrections do not fit in the days of this person")
  const epf = rest || i.pfOption === "NOT_COVERED" ? null : rule("EPF")
  const esi = rest ? null : rule("ESI"), tds = rule("TDS")
  const pt = i.state && !rest ? rule("PT", i.state) : null
  const lwf = i.state && !rest && needsLwf(i.state, i.month) ? rule("LWF", i.state) : null
  const oldRegime = i.tax.regime === "OLD", regime = tds?.value[oldRegime ? "old" : "new"]
  const savingsRule = oldRegime ? rule("SAVINGS") : null
  const lastTaxDay = lastDay(taxYearEnd(i.month))
  if (regime?.underAge && (!i.birthDate || ageOn(i.birthDate, lastTaxDay) >= regime.underAge))
    block("OLD_REGIME_AGE", i.birthDate ? `The old tax regime is not ready for people of ${regime.underAge} years or more` : "The date of birth is missing. The old tax regime needs it")
  if (i.extras.some((x) => x.hours !== undefined) && !i.overtime) block("NO_OVERTIME_RULE", "Set the working hours of a day before you pay overtime")
  if (issues.some((x) => x.level === "BLOCKING") || !tds || !regime || (!rest && (!esi || !pt))) return stop()

  const lines: ResultLine[] = []
  const add = (code: string, name: string, kind: SalaryComponentKind, amount: Money, trace: Trace, more: Partial<ResultLine> = {}) => {
    if (!amount.isZero()) lines.push({ code, name, kind, amount, forMonth: firstDay(i.month), trace, ...more })
  }
  const total = (kind: SalaryComponentKind) => sum(lines.filter((l) => l.kind === kind).map((l) => l.amount))

  // 2. Earnings of the paid days, then one-time items
  const regular = rest ? [] : earnedLines(days), pay: MonthLine[] = [...regular]
  for (const l of regular) add(l.component.code, l.component.name, l.component.kind, l.amount, l.trace)
  const current = days.parts.at(-1)!.salary.lines, full = statutoryWages(current)
  for (const x of i.extras) {
    const amount = x.hours !== undefined ? overtimeAmount(full.wages, days.basis, i.overtime!.hoursPerDay, x.hours, i.overtime!.times) : paisa(D(x.amount ?? 0))
    pay.push({ component: x.component, amount })
    add(x.component.code, x.component.name, x.component.kind, amount,
      x.hours !== undefined ? { formula: "wages / (days x hours a day) x hours x times", wages: text(full.wages), days: days.basis.toString(), hoursPerDay: i.overtime!.hoursPerDay, hours: x.hours, times: i.overtime!.times } : { formula: "entered amount" },
      { inputId: x.inputId, ...(x.forMonth ? { forMonth: firstDay(x.forMonth) } : {}) })
  }
  const gross = total("EARNING")

  // 3. Legal deductions
  const w = statutoryWages(pay)
  const wages = { wages: text(w.wages), counted: text(w.core), allowances: text(w.excluded), addedBack: text(w.addedBack) }
  const pf = epf && providentFund(w.wages, epf.value, i.pfOption, i.pensionMember)
  if (epf && pf) {
    const v = epf.value, r = { ruleId: epf.id }, base = { ...wages, ceiling: v.ceiling, base: text(pf.base), rounding: "nearest rupee" }
    add("PF_EMPLOYEE", "Provident Fund", "DEDUCTION", pf.employee, { formula: "base x rate", rate: v.employeeRate, ...base }, r)
    add("PENSION_EMPLOYER", "Employer pension", "EMPLOYER_CONTRIBUTION", pf.pension, { formula: "wages up to the ceiling x rate", rate: v.pensionRate, ...base, base: text(pf.capped) }, r)
    add("PF_EMPLOYER", "Employer Provident Fund", "EMPLOYER_CONTRIBUTION", pf.employer, { formula: "base x rate - pension", rate: v.employerRate, pension: text(pf.pension), ...base }, r)
    add("PF_INSURANCE", "PF insurance", "EMPLOYER_CONTRIBUTION", pf.insurance, { formula: "wages up to the ceiling x rate", rate: v.insuranceRate, ...base, base: text(pf.capped) }, r)
    add("PF_ADMIN", "PF administration", "EMPLOYER_CONTRIBUTION", pf.admin, { formula: "base x rate", rate: v.adminRate, ...base }, r)
  }
  const covered = !!esi && esiCovered(full.wages, i.month, esi.value, i.esi)
  const ins = esi && covered ? stateInsurance(w.wages, days.paid, esi.value) : null
  if (esi && ins) {
    const t = { formula: "wages x rate", ...wages, rounding: "next rupee" }
    add("ESI_EMPLOYEE", "State insurance (ESI)", "DEDUCTION", ins.employee, { ...t, rate: esi.value.employeeRate }, { ruleId: esi.id })
    add("ESI_EMPLOYER", "Employer state insurance (ESI)", "EMPLOYER_CONTRIBUTION", ins.employer, { ...t, rate: esi.value.employerRate, ...(ins.low ? { employeeShare: "none, low daily wage" } : {}) }, { ruleId: esi.id })
  }
  if (rest && !w.wages.isZero()) warn("NO_PF_ON_ARREARS", "The payroll of this month is finished, so there is no PF and ESI on the pay for earlier months in this settlement. Ask your payroll adviser")
  const profTax = pt ? professionalTax(gross, i.month, i.gender, pt.value) : ZERO
  if (!profTax) { block("PT_GENDER", "Professional Tax has a table for men and one for women. Ask your payroll adviser which one applies, then set it for this person"); return stop() }
  add("PROFESSIONAL_TAX", "Professional Tax", "DEDUCTION", profTax, { formula: "table of the state", state: i.state, gross: text(gross) }, { ruleId: pt?.id })
  const fund = lwf && welfareFund(gross, lwf.value)
  if (lwf && fund) {
    const t = { formula: "table of the state", state: i.state, gross: text(gross) }
    add("LWF_EMPLOYEE", "Labour welfare fund", "DEDUCTION", fund.employee, t, { ruleId: lwf.id })
    add("LWF_EMPLOYER", "Employer labour welfare fund", "EMPLOYER_CONTRIBUTION", fund.employer, t, { ruleId: lwf.id })
  }

  // 4. Income tax: the whole year, then the share of this month
  const taxablePay = sum(pay.filter((l) => l.component.kind === "EARNING" && l.component.taxable).map((l) => l.amount))
  const monthTaxable = sum(current.filter((l) => l.component.kind === "EARNING" && l.component.taxable).map((l) => l.amount))
  const s = i.tax.savings, by = (list: MonthLine[], code: string) => sum(list.filter((l) => l.component.code === code).map((l) => l.amount))
  const fullPf = savingsRule && epf ? providentFund(full.wages, epf.value, i.pfOption, i.pensionMember)?.employee ?? ZERO : ZERO
  const months = [...(s?.earlier ?? []).map((m) => ({ month: m.month, basic: D(m.basic), hra: D(m.hra), pf: D(m.pf) })), ...(rest ? [] : [{ month: i.month, basic: by(pay, "BASIC"), hra: by(pay, "HRA"), pf: pf?.employee ?? ZERO }])]
  let ahead = ZERO, monthsLeft = 1
  for (let m = addMonths(i.month, 1); m <= taxYearEnd(i.month) && !(i.left && monthOf(i.left) < m); m = addMonths(m, 1)) {
    const share = i.left && monthOf(i.left) === m ? D(daysFromTo(firstDay(m), i.left)).div(daysIn(m)) : D(1)
    ahead = ahead.plus(monthTaxable.times(share))
    months.push({ month: m, basic: paisa(by(current, "BASIC").times(share)), hra: paisa(by(current, "HRA").times(share)), pf: paisa(fullPf.times(share)) })
    monthsLeft++
  }
  const off = savingsRule && exemptions(s ?? { claims: [], rent: [], otherPf: "0" }, months, savingsRule.value), exempt = off?.total ?? ZERO
  const income = most(ZERO, D(i.tax.paidBefore).plus(taxablePay).plus(paisa(ahead)).minus(regime.standardDeduction).minus(exempt))
  const year = yearTax(income, regime, tds.value.cess)
  const due = monthTax(year.total, D(i.tax.taxBefore), monthsLeft)
  if (due.gt(0) && !i.hasPan) { block("NO_PAN", "Income tax must be deducted, but the PAN is missing"); return stop() }
  const left = gross.minus(total("DEDUCTION"))
  if (left.lt(0)) { block("NET_BELOW_ZERO", i.settlement ? "The deductions are more than the pay. Lower them, and collect the rest outside payroll" : "The deductions are more than the salary"); return stop() }
  const incomeTax = least(due, rupeeDown(left))
  if (incomeTax.lt(due)) warn("TAX_NOT_COVERED", i.settlement ? "The pay is too low for the income tax. This person must pay the rest of the tax" : "The salary is too low for the income tax of this month. The rest is spread over the next months")
  add("INCOME_TAX", "Income tax", "DEDUCTION", incomeTax, {
    formula: "(tax of the year - tax already deducted) / months left", regime: i.tax.regime, paidBefore: i.tax.paidBefore, thisMonth: text(taxablePay), monthsAhead: text(paisa(ahead)),
    standardDeduction: regime.standardDeduction, exemptions: text(exempt),
    ...(off ? { savingsRule: savingsRule!.id, ownProvidentFund: text(off.ownPf), savings: Object.fromEntries(Object.entries(off.parts).filter(([, v]) => !v.isZero()).map(([k, v]) => [k, text(v)])) } : {}), income: text(income), slabTax: text(year.slab), rebate: text(year.rebate), surcharge: text(year.surcharge),
    cess: text(year.cess), taxOfYear: text(year.total), alreadyDeducted: i.tax.taxBefore, monthsLeft, rounding: "nearest rupee",
  }, { ruleId: tds.id })

  // 5. Loans and advances: only as much as there is
  const moved: Result["moved"] = []
  for (const r of i.recoveries) {
    const wanted = D(r.amount), taken = least(wanted, most(ZERO, gross.minus(total("DEDUCTION"))))
    add(r.code, r.name, "DEDUCTION", taken, { formula: "instalment, up to the salary that is left", instalment: r.amount, ...(r.interestLeft ? { interestLeft: r.interestLeft } : {}) }, { loanInstalmentId: r.loanInstalmentId })
    if (taken.lt(wanted)) moved.push({ loanInstalmentId: r.loanInstalmentId, amount: wanted.minus(taken) })
  }
  if (moved.length) warn("RECOVERY_MOVED", i.settlement ? "The pay is too low for the whole loan or advance. Collect the rest outside payroll" : "The salary is too low for all instalments. The rest moves to the next month")

  // 6. Net salary in whole rupees. The difference is a line of its own, so all lines always add up
  const reimbursements = total("REIMBURSEMENT"), exact = gross.minus(total("DEDUCTION")).plus(reimbursements), net = rupee(exact)
  add("ROUNDING", "Rounding", "DEDUCTION", exact.minus(net), { formula: "net salary to the nearest rupee", before: text(exact) })
  return {
    ok: true, issues, lines, daysInMonth: days.basis, paidDays: rest ? ZERO : days.paid, unpaidDays: rest ? ZERO : days.unpaid,
    gross, deductions: total("DEDUCTION"), reimbursements, net, employerCost: gross.plus(total("EMPLOYER_CONTRIBUTION")), taxablePay, incomeTax, year: { income, tax: year.total, savings: exempt }, esiCovered: covered, moved,
  }
}

/** The taxable pay in the stored lines of one person. It uses the components as they were at the calculation. */
export function taxableOf(lines: { code: string; kind: SalaryComponentKind; amount: Money }[], i: PersonInput) {
  const taxable = new Set([...i.salaries.flatMap((s) => s.lines), ...i.extras].filter((l) => l.component.taxable).map((l) => l.component.code))
  return sum(lines.filter((l) => l.kind === "EARNING" && taxable.has(l.code)).map((l) => l.amount))
}
