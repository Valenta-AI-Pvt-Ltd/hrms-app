import { describe, expect, it } from "vitest"
import { addMonths, ageOn, daysIn, taxYearEnd, taxYearOf } from "./dates"
import { D } from "./money"
import { RULE_DATA } from "./rule-data"
import { pickRule, RULE_VALUES, type TaxRegimeRule } from "./rules"
import { monthFromStructure, splitMonth, StructureError, type Component, type DaysInput, type StructureLine } from "./salary"
import { statutoryWages, welfareFund } from "./statutory"
import { hraExemption } from "./savings"
import { yearTax } from "./tax"

const part = (code: string, more: Partial<Component> = {}): Component => ({ code, name: code, kind: "EARNING", taxable: true, wageClass: "WAGE", reducedByLop: true, ...more })

describe("income tax of a year", () => {
  const tds = RULE_DATA.find((r) => r.code === "TDS")!.value as { new: TaxRegimeRule; old: TaxRegimeRule }
  const total = (income: string, regime: "new" | "old" = "new") => yearTax(D(income), tds[regime], "0.04").total.toFixed(2)
  it.each([
    ["400000", "0.00"], ["1200000", "0.00"], ["1200010", "10.40"], ["1210000", "10400.00"], ["1725000", "150800.00"], ["1715000", "148720.00"],
    ["2400000", "312000.00"], ["5000000", "1123200.00"], // 3,00,000 + 30% of 26 lakh = 10,80,000, and 4%
    ["5010000", "1133600.00"], // surcharge near the limit: 10,000 more income, 10,000 more tax, and cess
    ["6000000", "1578720.00"], // 13,80,000 + 10% + 4%
  ])("new regime, %s", (income, tax) => { expect(total(income)).toBe(tax) })
  it.each([["250000", "0.00"], ["500000", "0.00"], ["500010", "13002.08"], ["1000000", "117000.00"], ["1500000", "273000.00"]])("old regime, %s", (income, tax) => { expect(total(income, "old")).toBe(tax) })

  it("never makes a higher income worth less", () => {
    for (const regime of ["new", "old"] as const) {
      let before = D(-1)
      for (let n = 0; n <= 60000000; n += 97000) {
        const t = yearTax(D(n), tds[regime], "0.04").total
        expect(t.gte(before)).toBe(true)
        before = t
      }
    }
  })
  it("takes the lowest of three for HRA", () => {
    const h = (received: number, rent: number) => hraExemption(D(received), D(rent), D(50000), "0.4", "0.1").toString()
    expect([h(25000, 20000), h(10000, 20000), h(25000, 60000), h(25000, 4000)]).toEqual(["15000", "10000", "20000", "0"])
  })
})

describe("statutory wages", () => {
  const w = (basic: number, hra: number, other = 0) => statutoryWages([{ component: part("B"), amount: D(basic) }, { component: part("H", { wageClass: "EXCLUDED" }), amount: D(hra) }], D(other)).wages.toString()
  it("adds back what is above half", () => {
    expect(w(20000, 40000, 16000)).toBe("22000") // the example of the ministry: total 76,000
    expect(w(20000, 40000)).toBe("30000")
    expect(w(30000, 30000)).toBe("30000")
  })
})

describe("from CTC to a month", () => {
  const lines: StructureLine[] = [
    { component: part("BASIC"), method: "PERCENT_OF_CTC", value: "50" },
    { component: part("HRA"), method: "PERCENT_OF_COMPONENT", value: "50", basedOnCode: "BASIC" },
    { component: part("SPECIAL"), method: "REMAINDER", value: null },
  ]
  const split = (l: StructureLine[], ctc: string, o?: Record<string, string>) => monthFromStructure(l, ctc, o).map((x) => x.amount.toFixed(2))
  const error = (l: StructureLine[], ctc: string, o?: Record<string, string>) => { try { monthFromStructure(l, ctc, o); return "none" } catch (e) { return e instanceof StructureError ? e.componentCode ?? e.message : "other" } }
  it("adds up to the paisa", () => {
    expect(split(lines, "1800000")).toEqual(["75000.00", "37500.00", "37500.00"])
    expect(split(lines, "1000000")).toEqual(["41666.67", "20833.34", "20833.32"])
    expect(split(lines, "1800000", { HRA: "30000" })).toEqual(["75000.00", "30000.00", "45000.00"])
  })
  it("names the component with the mistake", () => {
    const fixed: StructureLine = { component: part("BIG"), method: "FIXED", value: "90000" }
    expect(error([fixed, ...lines], "1200000")).toBe("SPECIAL")
    expect(error([lines[1], lines[0], lines[2]], "1200000")).toBe("HRA")
    expect(error(lines.slice(0, 2), "1200000")).toContain("exactly one")
    expect(error([...lines, lines[0]], "1200000")).toBe("BASIC")
    expect(error(lines, "1200000", { SPECIAL: "1" })).toBe("SPECIAL")
    expect(error(lines, "1200000", { NONE: "1" })).toBe("NONE")
    expect(error([{ ...fixed, component: part("FINE", { kind: "DEDUCTION" }) }, ...lines], "1200000")).toBe("FINE")
    expect(error(lines, "0")).toContain("above 0")
  })
})

describe("days", () => {
  const lines = [{ component: part("BASIC"), amount: D(30000) }]
  const days = (more: Partial<DaysInput>) => {
    const r = splitMonth({ month: "2027-01", dayBasis: "CALENDAR_DAYS", joined: "2020-01-01", left: null, salaries: [{ from: "2020-01-01", to: null, lines }], unpaid: [], ...more })
    return { text: `${r.paid}+${r.unpaid}/${r.basis}`, ...r }
  }
  it("counts joiners and leavers", () => {
    expect(days({}).text).toBe("31+0/31")
    expect(days({ joined: "2027-01-31" }).text).toBe("1+0/31")
    expect(days({ joined: "2027-01-10", left: "2027-01-12" }).text).toBe("3+0/31")
    expect(days({ joined: "2027-02-01" }).parts).toEqual([])
  })
  it("uses 30 days for a full month", () => {
    const f = (more: Partial<DaysInput>) => days({ dayBasis: "FIXED_30", ...more }).text
    expect([f({}), f({ month: "2027-02" }), f({ joined: "2027-01-02" }), f({ joined: "2027-01-31" }), f({ month: "2027-02", joined: "2027-02-02" })]).toEqual(["30+0/30", "30+0/30", "30+0/30", "1+0/30", "27+0/30"])
  })
  it("uses the working days", () => {
    const workingDates = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"]
    expect(days({ dayBasis: "WORKING_DAYS", workingDates, joined: "2027-01-06", unpaid: [{ date: "2027-01-07", days: "0.5" }] }).text).toBe("1.5+0.5/4")
  })
  it("splits at a salary change and puts unpaid days in the right part", () => {
    const salaries = [{ from: "2020-01-01", to: "2027-01-15", lines }, { from: "2027-01-16", to: null, lines }]
    const r = days({ salaries, unpaid: [{ date: "2027-01-15", days: "1" }], unpaidAdjustment: "0.5" })
    expect(r.parts.map((p) => [p.from, p.to, p.days.toString(), p.unpaid.toString()])).toEqual([["2027-01-01", "2027-01-15", "15", "1"], ["2027-01-16", "2027-01-31", "16", "0.5"]])
  })
  it("reports corrections that do not fit", () => {
    expect(days({ unpaidAdjustment: "-1" })).toMatchObject({ tooManyUnpaid: true, text: "31+0/31" })
    expect(days({ unpaidAdjustment: "40" })).toMatchObject({ tooManyUnpaid: true, text: "0+31/31" })
    expect(days({ joined: "2027-01-10", unpaid: [{ date: "2027-01-05", days: "1" }] }).tooManyUnpaid).toBe(true)
    expect(days({ unpaid: [{ date: "2027-01-05", days: "1" }], unpaidAdjustment: "-1" })).toMatchObject({ tooManyUnpaid: false, text: "31+0/31" })
  })
  it("knows the tax year", () => {
    expect(["2026-04", "2026-12", "2027-01", "2027-03"].map(taxYearEnd)).toEqual(Array(4).fill("2027-03"))
    expect([taxYearOf("2027-03"), taxYearOf("2027-04"), addMonths("2026-12", 1), addMonths("2027-01", -1), daysIn("2028-02")]).toEqual(["2026-27", "2027-28", "2027-01", "2026-12", 29])
    expect([ageOn("1967-04-01", "2027-03-31"), ageOn("1967-03-31", "2027-03-31")]).toEqual([59, 60])
  })
})

describe("legal rules", () => {
  it("are complete, and never overlap", () => {
    for (const r of RULE_DATA) {
      expect(() => RULE_VALUES[r.code].parse(r.value)).not.toThrow()
      expect(r.sourceUrl).toMatch(/^https:/)
      for (const o of RULE_DATA) if (o !== r && o.code === r.code && o.state === r.state) expect(o.from > (r.to ?? "9999") || r.from > (o.to ?? "9999")).toBe(true)
    }
  })
  it("refuse a broken value", () => {
    expect(() => pickRule([{ id: "x", code: "EPF", state: null, from: "2020-01-01", to: null, checked: true, value: { ceiling: 25000 } }], "EPF", null, "2027-01")).toThrow()
  })
  it("have a table for the welfare fund, once somebody confirms the amounts", () => {
    // Made-up amounts: the real ones are not confirmed
    const rule = { bands: [{ upTo: "3000", employee: "1", employer: "3" }, { upTo: null, employee: "2", employer: "6" }] }
    expect([welfareFund(D(3000), rule)!.employee.toString(), welfareFund(D(3001), rule)!.employer.toString(), welfareFund(D(0), rule)]).toEqual(["1", "6", null])
  })
})
