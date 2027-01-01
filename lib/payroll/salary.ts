import type { ComponentMethod, PayDayBasis, SalaryComponentKind, WageClass } from "@prisma/client"
import { addDays, daysFromTo, daysIn, firstDay, lastDay } from "./dates"
import { D, most, paisa, sum, ZERO, type Money } from "./money"

export type Component = { code: string; name: string; kind: SalaryComponentKind; taxable: boolean; wageClass: WageClass; reducedByLop: boolean; onPayslip?: boolean }
export type MonthLine = { component: Component; amount: Money }

/** Codes of the lines that the calculation makes itself. A company cannot use them for its own components. */
export const RESERVED_CODES = ["PF_EMPLOYEE", "PF_EMPLOYER", "PENSION_EMPLOYER", "PF_INSURANCE", "PF_ADMIN", "ESI_EMPLOYEE", "ESI_EMPLOYER", "PROFESSIONAL_TAX", "LWF_EMPLOYEE", "LWF_EMPLOYER", "INCOME_TAX", "ROUNDING", "LOAN_RECOVERY", "ADVANCE_RECOVERY", "TRAVEL_CLAIM", "NOTICE_PAY", "NOTICE_RECOVERY", "LEAVE_ENCASHMENT", "GRATUITY"] as const

// ---- From the yearly CTC to the month

export type StructureLine = { component: Component; method: ComponentMethod; value: string | null; basedOnCode?: string | null }
export class StructureError extends Error {
  constructor(message: string, readonly componentCode?: string) { super(message) }
}

/**
 * Splits a yearly CTC into monthly amounts. Every line together is exactly the CTC of a month.
 * An EMPLOYER_CONTRIBUTION line only keeps a part of the CTC free: the real contributions are calculated each month.
 */
export function monthFromStructure(lines: StructureLine[], ctcYear: string, overrides: Record<string, string> = {}): (MonthLine & { overridden: boolean })[] {
  const month = paisa(D(ctcYear).div(12))
  if (month.lte(0)) throw new StructureError("The CTC must be above 0")
  if (lines.filter((l) => l.method === "REMAINDER").length !== 1) throw new StructureError("A structure needs exactly one component that takes the remaining amount")
  const codes = lines.map((l) => l.component.code)
  const deduction = lines.find((l) => l.component.kind === "DEDUCTION")
  if (deduction) throw new StructureError("A deduction cannot be part of the CTC", deduction.component.code)
  const twice = codes.find((c, i) => codes.indexOf(c) !== i)
  if (twice) throw new StructureError("A component can be used only once", twice)
  const unknown = Object.keys(overrides).find((c) => !codes.includes(c))
  if (unknown) throw new StructureError("This component is not in the structure", unknown)

  const amounts = new Map<string, Money>()
  for (const l of lines) {
    const code = l.component.code, own = overrides[code]
    if (own !== undefined) { amounts.set(code, paisa(D(own))); continue }
    if (l.method === "REMAINDER") continue
    if (l.value === null) throw new StructureError("Enter a value", code)
    if (l.method === "FIXED") amounts.set(code, paisa(D(l.value)))
    if (l.method === "PERCENT_OF_CTC") amounts.set(code, paisa(month.times(l.value).div(100)))
    if (l.method === "PERCENT_OF_COMPONENT") {
      const base = amounts.get(l.basedOnCode ?? "")
      if (!base) throw new StructureError(`${l.basedOnCode ?? "The other component"} must come before this component`, code)
      amounts.set(code, paisa(base.times(l.value).div(100)))
    }
  }
  const rest = lines.find((l) => l.method === "REMAINDER")!.component.code
  if (!amounts.has(rest)) amounts.set(rest, month.minus(sum([...amounts.values()])))
  for (const [code, a] of amounts) if (a.lt(0)) throw new StructureError(code === rest ? "The other components are more than the CTC" : "An amount cannot be below 0", code)
  if (!sum([...amounts.values()]).eq(month)) throw new StructureError("The components do not add up to the CTC", rest)
  return lines.map((l) => ({ component: l.component, amount: amounts.get(l.component.code)!, overridden: overrides[l.component.code] !== undefined }))
}

// ---- Days

export type Salary = { from: string; to: string | null; lines: MonthLine[] }
export type DaysInput = {
  month: string
  dayBasis: PayDayBasis
  /** Only for WORKING_DAYS: the working days of the month */
  workingDates?: string[]
  joined: string
  left: string | null
  salaries: Salary[]
  /** Unpaid days, 0.5 or 1 for each date */
  unpaid: { date: string; days: string }[]
  /** More unpaid days (above 0) or days given back (below 0), entered by HR for the month */
  unpaidAdjustment?: string
}
export type Part = { from: string; to: string; salary: Salary; days: Money; unpaid: Money }
export type MonthDays = { parts: Part[]; basis: Money; paid: Money; unpaid: Money; noSalaryFrom: string | null; tooManyUnpaid: boolean }

/** Splits the month at every salary change, at the first and at the last working day. */
export function splitMonth(i: DaysInput): MonthDays {
  const start = i.joined > firstDay(i.month) ? i.joined : firstDay(i.month)
  const end = i.left && i.left < lastDay(i.month) ? i.left : lastDay(i.month)
  const count = (from: string, to: string) => i.dayBasis === "WORKING_DAYS" ? D((i.workingDates ?? []).filter((d) => d >= from && d <= to).length) : D(daysFromTo(from, to))
  const basis = i.dayBasis === "FIXED_30" ? D(30) : count(firstDay(i.month), lastDay(i.month))

  const parts: Part[] = []
  let noSalaryFrom: string | null = null
  for (let day = start; day <= end;) {
    const salary = i.salaries.find((s) => s.from <= day && (s.to === null || s.to >= day))
    if (!salary) { noSalaryFrom = day; break }
    const to = salary.to && salary.to < end ? salary.to : end
    parts.push({ from: day, to, salary, days: count(day, to), unpaid: ZERO })
    day = addDays(to, 1)
  }
  // With 30 days a month, a full month is always 30 and a part of a month is never more
  if (i.dayBasis === "FIXED_30" && parts.length) {
    const present = sum(parts.map((p) => p.days)), full = present.eq(daysIn(i.month))
    const longest = parts.reduce((a, b) => (b.days.gt(a.days) ? b : a))
    if (full || present.gt(30)) longest.days = longest.days.plus(D(30).minus(present))
  }

  let tooManyUnpaid = false
  for (const u of i.unpaid) {
    const part = parts.find((p) => p.from <= u.date && p.to >= u.date)
    if (part) part.unpaid = part.unpaid.plus(u.days)
    else tooManyUnpaid = true // a day before joining or after leaving
  }
  // HR's correction belongs to the month, not to a date: use the last part first
  let more = D(i.unpaidAdjustment ?? 0)
  for (const p of [...parts].reverse()) {
    const wanted = p.unpaid.plus(more), kept = most(ZERO, wanted.gt(p.days) ? p.days : wanted)
    more = wanted.minus(kept)
    p.unpaid = kept
  }
  if (!more.isZero()) tooManyUnpaid = true
  const unpaid = sum(parts.map((p) => p.unpaid))
  return { parts, basis, paid: sum(parts.map((p) => p.days)).minus(unpaid), unpaid, noSalaryFrom, tooManyUnpaid }
}

export type Earned = MonthLine & { trace: { formula: string; daysInMonth: string; parts: { from: string; to: string; monthAmount: string; days: string }[] } }

/** Monthly amount × paid days ÷ days in the month, for each part. Rounded once for each component. */
export function earnedLines(d: MonthDays): Earned[] {
  const out = new Map<string, { component: Component; exact: Money; parts: Earned["trace"]["parts"] }>()
  for (const p of d.parts) {
    for (const l of p.salary.lines) {
      if (l.component.kind === "EMPLOYER_CONTRIBUTION") continue // only a place in the CTC
      const days = l.component.reducedByLop ? p.days.minus(p.unpaid) : p.days
      const row = out.get(l.component.code) ?? { component: l.component, exact: ZERO, parts: [] }
      row.exact = row.exact.plus(l.amount.times(days).div(d.basis))
      row.parts.push({ from: p.from, to: p.to, monthAmount: l.amount.toFixed(2), days: days.toString() })
      out.set(l.component.code, row)
    }
  }
  return [...out.values()].map((r) => ({ component: r.component, amount: paisa(r.exact), trace: { formula: "month amount x paid days / days in the month", daysInMonth: d.basis.toString(), parts: r.parts } }))
}

/** Hours × the hourly wage × how many times. The hourly wage comes from the statutory wages of a full month. */
export const overtimeAmount = (monthWages: Money, daysInMonth: Money, hoursPerDay: string, hours: string, times: string): Money =>
  paisa(monthWages.times(hours).times(times).div(daysInMonth.times(hoursPerDay)))
