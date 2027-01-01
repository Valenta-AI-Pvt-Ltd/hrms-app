import { describe, expect, it } from "vitest"
import { rupees } from "./format"
import { RULE_DATA } from "./rule-data"
import { ruleFacts } from "./rule-text"
import { parseCsv } from "../read-sheet"

describe("payroll texts", () => {
  it("writes rupees the Indian way", () => {
    expect([rupees("1800000.00"), rupees("41666.67"), rupees("0")]).toEqual(["₹18,00,000", "₹41,666.67", "₹0"])
  })
  it("says every rule in words", () => {
    const of = (id: string) => ruleFacts(id.split(":")[0], RULE_DATA.find((r) => r.id === id)!.value)
    expect(of("EPF:2026-09-17")[0]).toBe("Wage ceiling ₹25,000")
    expect(of("PT:MH:2023-04-01")[0]).toBe("Men, a month: up to ₹7,500: ₹0, up to ₹10,000: ₹175, above: ₹200 (February ₹300)")
    expect(of("TDS:2026-27").at(-1)).toBe("Cess 4%")
    for (const r of RULE_DATA) expect(ruleFacts(r.code, r.value).join(" ")).not.toMatch(/undefined|NaN|cannot be read/)
    expect(ruleFacts("EPF", {})).toEqual(["This rule cannot be read"])
  })
  it("reads a CSV with quotes and commas", () => {
    expect(parseCsv('a,b\r\n"16,00,000","say ""hi"""\n')).toEqual([["a", "b"], ["16,00,000", 'say "hi"']])
  })
})
