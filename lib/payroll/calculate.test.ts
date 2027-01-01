import { describe, expect, it } from "vitest"
import { calculate, type Extra, type PersonInput } from "./calculate"
import { D } from "./money"
import { RULE_DATA } from "./rule-data"
import type { RuleRow } from "./rules"
import type { Component } from "./salary"

const part = (code: string, more: Partial<Component> = {}): Component => ({ code, name: code, kind: "EARNING", taxable: true, wageClass: "WAGE", reducedByLop: true, ...more })
const BASIC = part("BASIC"), HRA = part("HRA", { wageClass: "EXCLUDED" }), SPECIAL = part("SPECIAL")
const checked: RuleRow[] = RULE_DATA.map((r) => ({ ...r, checked: true }))
const pay = (basic: number | string, hra: number | string = 0, special: number | string = 0) =>
  [{ component: BASIC, amount: D(basic) }, { component: HRA, amount: D(hra) }, { component: SPECIAL, amount: D(special) }].filter((l) => !l.amount.isZero())

const person = (more: Partial<PersonInput> = {}): PersonInput => ({
  month: "2026-11", dayBasis: "CALENDAR_DAYS", joined: "2020-01-01", left: null, salaries: [{ from: "2026-04-01", to: null, lines: pay(75000, 37500, 37500) }],
  unpaid: [], extras: [], recoveries: [], pfOption: "UP_TO_CEILING", pensionMember: true, esi: { coveredInPeriod: false, disability: false }, state: "MH", gender: "Male",
  birthDate: "1990-05-10", hasPan: true, tax: { regime: "NEW", paidBefore: "0", taxBefore: "0" }, ...more,
})
const earning = (basic: number | string) => ({ salaries: [{ from: "2020-01-01", to: null, lines: pay(basic) }] })
const run = (more: Partial<PersonInput> = {}, rows = checked) => calculate(person(more), rows)
const line = (r: ReturnType<typeof run>, code: string) => r.lines.find((l) => l.code === code)?.amount.toFixed(2) ?? "0.00"
const codes = (r: ReturnType<typeof run>) => r.issues.map((x) => x.code)

// The expected amounts are worked out by hand from the approved design. They become final when the payroll adviser confirms them.
describe("golden cases", () => {
  it("two unpaid days of 30, with 1,50,000 a month", () => {
    const r = run({ unpaid: [{ date: "2026-11-10", days: "1" }, { date: "2026-11-11", days: "1" }], tax: { regime: "NEW", paidBefore: "1050000", taxBefore: "87969" } })
    expect(r.issues).toEqual([])
    expect(Object.fromEntries(r.lines.map((l) => [l.code, l.amount.toFixed(2)]))).toEqual({
      BASIC: "70000.00", HRA: "35000.00", SPECIAL: "35000.00", PF_EMPLOYEE: "3000.00", PENSION_EMPLOYER: "2083.00", PF_EMPLOYER: "917.00", PF_INSURANCE: "125.00", PF_ADMIN: "125.00",
      PROFESSIONAL_TAX: "200.00", INCOME_TAX: "12150.00",
    })
    expect([r.paidDays, r.unpaidDays, r.gross, r.deductions, r.net, r.employerCost].map(String)).toEqual(["28", "2", "140000", "15350", "124650", "143250"])
    expect(r.lines.find((l) => l.code === "INCOME_TAX")!.trace).toMatchObject({ income: "1715000.00", taxOfYear: "148720.00", monthsLeft: 5 })
  })

  it("joined on the 16th", () => {
    const r = run({ joined: "2026-11-16", ...earning(30000) })
    expect([r.paidDays.toString(), line(r, "BASIC")]).toEqual(["15", "15000.00"])
  })

  it("PF: 25,000 is the ceiling, 15,000 was the ceiling before", () => {
    expect(line(run(earning(25000)), "PF_EMPLOYEE")).toBe("3000.00")
    expect(line(run(earning(40000)), "PF_EMPLOYEE")).toBe("3000.00")
    expect(line(run({ month: "2026-08", ...earning(40000) }), "PF_EMPLOYEE")).toBe("1800.00")
    const full = run({ ...earning(40000), pfOption: "FULL_WAGES" })
    expect(["PF_EMPLOYEE", "PENSION_EMPLOYER", "PF_EMPLOYER", "PF_INSURANCE", "PF_ADMIN"].map((c) => line(full, c))).toEqual(["4800.00", "2083.00", "2717.00", "125.00", "200.00"])
    expect(line(run({ ...earning(40000), pfOption: "NOT_COVERED" }), "PF_EMPLOYEE")).toBe("0.00")
    const noPension = run({ ...earning(40000), pensionMember: false })
    expect([line(noPension, "PENSION_EMPLOYER"), line(noPension, "PF_EMPLOYER")]).toEqual(["0.00", "3000.00"])
  })

  it("ESI: up to 21,000, and until the end of the period after a raise", () => {
    const both = (more: Partial<PersonInput>) => { const r = run(more); return [line(r, "ESI_EMPLOYEE"), line(r, "ESI_EMPLOYER")] }
    const inPeriod = { esi: { coveredInPeriod: true, disability: false } }
    expect(both(earning(20000))).toEqual(["150.00", "650.00"])
    expect(both(earning(21000))).toEqual(["158.00", "683.00"]) // 157.50 and 682.50, to the next rupee
    expect(both(earning(21001))).toEqual(["0.00", "0.00"])
    expect(both({ ...earning(22000), ...inPeriod })).toEqual(["165.00", "715.00"])
    expect(both({ ...earning(25000), esi: { coveredInPeriod: false, disability: true } })).toEqual(["188.00", "813.00"])
    // A new period starts in April and October
    expect(both({ month: "2026-10", ...earning(22000), ...inPeriod })).toEqual(["0.00", "0.00"])
    // Unpaid days do not bring anybody into ESI
    expect(both({ ...earning(24000), unpaid: [{ date: "2026-11-02", days: "1" }], unpaidAdjustment: "9" })).toEqual(["0.00", "0.00"])
    // 176 a day: no employee share
    expect(both(earning(5280))).toEqual(["0.00", "172.00"])
  })

  it.each([
    ["Male", "7500", "0.00"], ["Male", "7501", "175.00"], ["Male", "10000", "175.00"], ["Male", "10001", "200.00"],
    ["Female", "25000", "0.00"], ["female", "25001", "200.00"],
  ])("Professional Tax: %s, %s", (gender, amount, tax) => { expect(line(run({ gender, ...earning(amount) }), "PROFESSIONAL_TAX")).toBe(tax) })

  it("Professional Tax in February is 300", () => {
    expect(line(run({ month: "2027-02", ...earning(50000) }), "PROFESSIONAL_TAX")).toBe("300.00")
    expect(line(run({ month: "2027-02", gender: "Female", ...earning(50000) }), "PROFESSIONAL_TAX")).toBe("300.00")
  })

  it("a loan instalment larger than the salary moves on", () => {
    const r = run({ ...earning(4000), pfOption: "NOT_COVERED", esi: { coveredInPeriod: false, disability: false }, dayBasis: "CALENDAR_DAYS", recoveries: [{ loanInstalmentId: "l1", code: "LOAN", name: "Loan", amount: "5000" }, { loanInstalmentId: "l2", code: "LOAN", name: "Loan", amount: "10" }] })
    expect([line(r, "LOAN"), r.net.toString(), r.moved.map((m) => m.amount.toString())]).toEqual(["4000.00", "0", ["1000", "10"]])
    expect(codes(r)).toEqual(["RECOVERY_MOVED"])
  })
})

describe("problems that stop the calculation", () => {
  const blocked = (more: Partial<PersonInput>, rows = checked) => {
    const r = run(more, rows)
    expect([r.ok, r.lines.length, r.net.toString()]).toEqual([false, 0, "0"])
    return codes(r)
  }
  it("rules: missing, not confirmed, or changing during the month", () => {
    expect(blocked({}, RULE_DATA.map((r) => ({ ...r, checked: false })))).toEqual(["RULE_NOT_CHECKED", "RULE_NOT_CHECKED", "RULE_NOT_CHECKED", "RULE_NOT_CHECKED"])
    expect(blocked({ month: "2026-09" })).toEqual(["RULE_CHANGES_IN_MONTH"]) // the PF ceiling changed on the 17th
    expect(blocked({ month: "2027-04" })).toEqual(["RULE_MISSING"]) // the tax of 2027-28 is not decided yet
    expect(blocked({ month: "2026-12" })).toEqual(["RULE_MISSING"]) // labour welfare fund, not confirmed
    expect(blocked({ state: "KA" })).toEqual(["RULE_MISSING"])
  })
  it("people: salary, state, gender, PAN and age", () => {
    expect(blocked({ salaries: [{ from: "2026-11-10", to: null, lines: pay(30000) }] })).toEqual(["NO_SALARY"])
    expect(blocked({ left: "2026-10-31" })).toEqual(["NOT_EMPLOYED"])
    expect(blocked({ state: null })).toEqual(["NO_STATE"])
    for (const gender of [null, "", "Other", "Prefer not to say"]) expect(blocked({ gender })).toEqual(["PT_GENDER"])
    expect(blocked({ hasPan: false, tax: { regime: "NEW", paidBefore: "1050000", taxBefore: "0" } })).toEqual(["NO_PAN"])
    expect(run({ hasPan: false, ...earning(30000) }).ok).toBe(true) // no tax to deduct
    const old = { regime: "OLD" as const, paidBefore: "0", taxBefore: "0" }
    expect(blocked({ tax: old, birthDate: "1967-03-31" })).toEqual(["OLD_REGIME_AGE"])
    expect(blocked({ tax: old, birthDate: null })).toEqual(["OLD_REGIME_AGE"])
    expect(run({ tax: old, birthDate: "1967-04-01" }).ok).toBe(true)
  })
  it("deductions above the salary, and overtime without working hours", () => {
    const x: Extra = { inputId: "1", component: part("FINE", { kind: "DEDUCTION" }), amount: "200000" }
    expect(blocked({ extras: [x] })).toEqual(["NET_BELOW_ZERO"])
    expect(blocked({ extras: [{ inputId: "1", component: part("OVERTIME"), hours: "5" }] })).toEqual(["NO_OVERTIME_RULE"])
  })
})

describe("one-time items and tax", () => {
  it("adds overtime, a bonus and a claim", () => {
    const r = run({
      ...earning(30000), overtime: { hoursPerDay: "8", times: "2" }, extras: [
        { inputId: "a", component: part("OVERTIME"), hours: "4" }, // 30,000 / (30 x 8) = 125 an hour
        { inputId: "b", component: part("BONUS", { wageClass: "EXCLUDED" }), amount: "5000" },
        { inputId: "c", component: part("TRAVEL", { kind: "REIMBURSEMENT", wageClass: "OUTSIDE" }), amount: "1234.40" },
      ],
    })
    expect([line(r, "OVERTIME"), r.gross.toString(), r.reimbursements.toString(), r.taxablePay.toString()]).toEqual(["1000.00", "36000", "1234.4", "36000"])
    expect(r.lines.find((l) => l.code === "BONUS")!.inputId).toBe("b")
    expect([r.net.toString(), line(r, "ROUNDING")]).toEqual(["34034", "0.40"])
  })
  it("counts only the months until the person leaves", () => {
    const r = run({ left: "2026-12-31", tax: { regime: "NEW", paidBefore: "1050000", taxBefore: "0" } })
    // 9 months x 1,50,000 - 75,000 = 12,75,000: 71,250 and 4% cess, over 2 months
    expect(r.lines.find((l) => l.code === "INCOME_TAX")!.trace).toMatchObject({ income: "1275000.00", monthsLeft: 2, taxOfYear: "74100.00" })
    expect(line(r, "INCOME_TAX")).toBe("37050.00")
  })
  it("deducts no more tax than there is salary", () => {
    const r = run({ left: "2026-11-02", tax: { regime: "NEW", paidBefore: "3000000", taxBefore: "0" } })
    expect([codes(r), r.net.toString()]).toEqual([["TAX_NOT_COVERED"], "0"])
  })
  it("never gives tax back", () => {
    expect(line(run({ ...earning(30000), tax: { regime: "NEW", paidBefore: "0", taxBefore: "50000" } }), "INCOME_TAX")).toBe("0.00")
  })
  it("uses tax savings only in the old regime", () => {
    const savings = { claims: [{ section: "INVESTMENT" as const, amount: "100000" }, { section: "HEALTH_PARENTS" as const, amount: "40000", senior: true }], rent: [{ month: "2026-04", rent: "30000", metro: true }], earlier: [], otherPf: "0" }
    const of = (regime: "NEW" | "OLD") => run({ month: "2026-04", tax: { regime, savings, paidBefore: "0", taxBefore: "0" } })
    // Old: 18,00,000 - 50,000. Own PF 1,800 a month until September, because April has the old ceiling: 21,600.
    // Investments 1,21,600, parents 40,000, rent 30,000 - 7,500 = 22,500
    expect(of("NEW").year).toMatchObject({ savings: D(0), income: D(1725000) })
    expect([of("OLD").year!.savings.toString(), of("OLD").year!.income.toString()]).toEqual(["184100", "1565900"])
    expect(of("OLD").lines.find((l) => l.code === "INCOME_TAX")!.trace.savings).toEqual({ INVESTMENT: "121600.00", HEALTH_PARENTS: "40000.00", RENT: "22500.00" })
  })
  it("stops the old regime without a confirmed rule for savings, and only that", () => {
    const rows = checked.map((r) => ({ ...r, checked: r.code !== "SAVINGS" })), tax = (regime: "NEW" | "OLD") => ({ tax: { regime, paidBefore: "0", taxBefore: "0" } })
    expect(codes(run(tax("OLD"), rows))).toEqual(["RULE_NOT_CHECKED"])
    expect(run(tax("NEW"), rows).ok).toBe(true)
  })
})

describe("always true", () => {
  // A fixed seed: the same 500 people in every run
  let seed = 7
  const next = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n }
  it("lines add up, the net is a whole rupee and not below zero, and a second run gives the same", () => {
    let calculated = 0
    for (let k = 0; k < 500; k++) {
      const month = ["2026-04", "2026-07", "2026-10", "2026-11", "2027-01", "2027-02"][next(6)]
      const day = (n: number) => `${month}-${String(1 + next(n)).padStart(2, "0")}`
      const change = `${month}-15`
      const lines = () => pay(`${3000 + next(200000)}.${10 + next(89)}`, next(90000), next(90000))
      const p = person({
        month, dayBasis: next(2) ? "CALENDAR_DAYS" : "FIXED_30", joined: next(5) ? "2020-01-01" : day(28), left: next(6) ? null : `${month}-28`,
        salaries: next(3) ? [{ from: "2020-01-01", to: null, lines: lines() }] : [{ from: "2020-01-01", to: `${month}-14`, lines: lines() }, { from: change, to: null, lines: lines() }],
        unpaid: next(2) ? [] : [{ date: day(28), days: next(2) ? "1" : "0.5" }], unpaidAdjustment: String(next(5) - 2),
        extras: next(2) ? [] : [{ inputId: "x", component: part("BONUS"), amount: `${next(50000)}.55` }],
        recoveries: next(2) ? [] : [{ loanInstalmentId: "l", code: "LOAN", name: "Loan", amount: `${next(60000)}.25` }],
        gender: next(2) ? "Male" : "Female", pfOption: next(2) ? "UP_TO_CEILING" : "FULL_WAGES", tax: { regime: next(2) ? "NEW" : "OLD", ...(next(2) ? { savings: { claims: [{ section: "INVESTMENT" as const, amount: String(next(200000)) }], rent: [{ month, rent: String(next(60000)), metro: !!next(2) }], earlier: [], otherPf: "0" } } : {}), paidBefore: String(next(3000000)), taxBefore: String(next(200000)) },
      })
      const r = calculate(p, checked)
      expect(r.ok, JSON.stringify(r.issues)).toBe(true)
      calculated++
      const of = (kind: string) => r.lines.filter((l) => l.kind === kind).reduce((a, l) => a.plus(l.amount), D(0))
      expect(of("EARNING").eq(r.gross) && of("DEDUCTION").eq(r.deductions) && of("REIMBURSEMENT").eq(r.reimbursements)).toBe(true)
      expect(r.gross.minus(r.deductions).plus(r.reimbursements).eq(r.net)).toBe(true)
      expect(r.employerCost.eq(r.gross.plus(of("EMPLOYER_CONTRIBUTION")))).toBe(true)
      expect(r.net.isInteger() && r.net.gte(0)).toBe(true)
      expect(r.lines.every((l) => l.amount.decimalPlaces() <= 2)).toBe(true)
      expect(r.paidDays.gte(0) && r.unpaidDays.gte(0) && r.paidDays.plus(r.unpaidDays).lte(r.daysInMonth)).toBe(true)
      for (const m of r.moved) expect(m.amount.gt(0)).toBe(true)
      expect(JSON.stringify(calculate(p, checked))).toBe(JSON.stringify(r))
    }
    expect(calculated).toBe(500)
  })
})
