import { describe, expect, it } from "vitest"
import { compareWithOld, oldAmount, type Comparison, type OwnResult } from "@/lib/payroll/compare"
import { D } from "@/lib/payroll/money"

const person = (code: string, basic: number, pf: number, more: Partial<OwnResult> = {}): OwnResult => ({
  code, name: `P ${code}`, ok: true, gross: D(basic), deductions: D(pf), net: D(basic - pf),
  lines: [{ code: "BASIC", name: "Basic", amount: D(basic) }, { code: "PF_EMPLOYEE", name: "Provident Fund", amount: D(pf) }], ...more,
})
const good = (r: ReturnType<typeof compareWithOld>) => { if ("errors" in r) throw new Error(r.errors.join()); return r as Comparison }
const bad = (r: ReturnType<typeof compareWithOld>) => ("errors" in r ? r.errors : [])

describe("Comparison with the old payroll", () => {
  it("finds the columns by the name or the code of a component", () => {
    const r = good(compareWithOld([{ empcode: "e1", name: "x", grosssalary: "₹50,000", basic: "50000", pfemployee: "3000", netpay: "47000.00", shiftpay: "" }], [person("E1", 50000, 3000)]))
    expect(r).toMatchObject({ compared: ["Gross salary", "Net salary", "Basic", "Provident Fund"], ignored: ["shiftpay"], same: 1, different: [], onlyHere: [], onlyFile: [] })
  })
  it("counts a difference from one rupee, up and down", () => {
    const at = (net: string) => good(compareWithOld([{ code: "E1", net }], [person("E1", 50000, 3000)])).different
    expect(at("47000.99")).toEqual([]); expect(at("46999.01")).toEqual([])
    expect(at("47001")[0].cells).toEqual([{ label: "Net salary", old: "47001.00", now: "47000.00", difference: "-1.00" }])
    expect(at("46999")[0].cells[0].difference).toBe("1.00")
  })
  it("finds a wrong deduction that another one hides in the net salary", () => {
    const r = good(compareWithOld([{ code: "E1", net: "47000", basic: "49000", providentfund: "2000" }], [person("E1", 50000, 3000)]))
    expect(r.different[0].cells.map((c) => [c.label, c.difference])).toEqual([["Basic", "1000.00"], ["Provident Fund", "1000.00"]])
  })
  it("adds a line for an earlier month to the usual line", () => {
    const p = person("E1", 50000, 3000); p.lines.push({ code: "BASIC", name: "Basic for March 2027", amount: D(500) })
    expect(good(compareWithOld([{ code: "E1", net: "47000", basic: "50500" }], [p]))).toMatchObject({ same: 1, compared: ["Net salary", "Basic"] })
  })
  it("names the people who are only on one side, and adds up only the people in both", () => {
    const r = good(compareWithOld([{ code: "E1", net: "47000" }, { code: "E9", net: "1" }, { code: "E3", net: "5" }], [person("E1", 50000, 3000), person("E2", 1, 0), person("E3", 0, 0, { ok: false })]))
    expect(r).toMatchObject({ same: 1, onlyHere: [{ code: "E2" }], onlyFile: ["E9"], waiting: [{ code: "E3" }], net: { old: "47000.00", now: "47000.00" } })
  })
  it("refuses a file that it cannot read safely", () => {
    const own = [person("E1", 1, 0)]
    expect(bad(compareWithOld([{ net: "1" }], own))[0]).toContain("Employee code")
    expect(bad(compareWithOld([{ code: "E1" }], own))[0]).toContain("Net salary")
    expect(bad(compareWithOld([{ code: "E1", net: "1" }, { code: " e1 ", net: "1" }, { code: "", net: "1" }, { code: "E2", net: "" }, { code: "E3", net: "abc" }], own))).toEqual([
      "Row 3:  e1  is in the file twice", "Row 4: the employee code is missing", "Row 5: the net salary is missing", "Row 6: abc is not an amount"])
  })
  it("reads the numbers of a spreadsheet", () => {
    expect(["₹1,50,000.5", "-", "", "-20", "0.30000000000000004"].map((v) => oldAmount(v)?.toFixed(2))).toEqual(["150000.50", "0.00", "0.00", "-20.00", "0.30"])
    expect(["1e5", "(200)", "NaN", "1.2.3"].map(oldAmount)).toEqual([null, null, null, null])
  })
})
