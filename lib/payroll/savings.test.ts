import { describe, expect, it } from "vitest"
import { D } from "./money"
import { RULE_DATA } from "./rule-data"
import type { RuleValue } from "./rules"
import { amountOf, claimsOf, exemptions, metroCity, onlyAccepted, type DeclaredItem, type Savings } from "./savings"

const rule = RULE_DATA.find((r) => r.code === "SAVINGS")!.value as RuleValue<"SAVINGS">
const item = (more: Partial<DeclaredItem> = {}): DeclaredItem => ({ section: "INVESTMENT", declared: D(100000), accepted: null, status: "DECLARED", details: {}, ...more })
const months = ["2026-04", "2026-05"].map((month) => ({ month, basic: D(50000), hra: D(25000), pf: D(3000) }))
const parts = (s: Partial<Savings>) => Object.fromEntries(Object.entries(exemptions({ claims: [], rent: [], otherPf: "0", ...s }, months, rule).parts).filter(([, v]) => !v.isZero()).map(([k, v]) => [k, v.toString()]))

describe("tax savings", () => {
  it("never goes above a limit", () => {
    expect(parts({})).toEqual({ INVESTMENT: "6000" }) // own Provident Fund
    expect(parts({ claims: [{ section: "INVESTMENT", amount: "143999" }], otherPf: "1" })).toEqual({ INVESTMENT: "150000" })
    expect(parts({ claims: (["INVESTMENT", "NPS", "HEALTH_SELF", "HOME_LOAN"] as const).map((section) => ({ section, amount: "900000" })) })).toEqual({ INVESTMENT: "150000", NPS: "50000", HEALTH_SELF: "25000", HOME_LOAN: "200000" })
    expect(parts({ claims: [{ section: "HEALTH_SELF", amount: "60000", senior: true }, { section: "HEALTH_PARENTS", amount: "60000" }] })).toEqual({ INVESTMENT: "6000", HEALTH_SELF: "50000", HEALTH_PARENTS: "25000" })
  })
  it("takes the lowest of three for rent, each month by itself", () => {
    // Rent 20,000 - 5,000 = 15,000. Then HRA 25,000 is the lowest in a big city, 40% of basic = 20,000 elsewhere
    expect(parts({ rent: [{ month: "2026-04", rent: "20000", metro: false }] }).RENT).toBe("15000")
    expect(parts({ rent: [{ month: "2026-04", rent: "90000", metro: true }, { month: "2026-05", rent: "90000", metro: false }] }).RENT).toBe("45000")
    expect(parts({ rent: [{ month: "2026-04", rent: "5000", metro: true }, { month: "2026-08", rent: "90000", metro: true }] }).RENT).toBeUndefined() // too low, and a month without salary
    expect([metroCity(" pune ", rule), metroCity("Nashik", rule)]).toEqual([true, false])
  })
  it("uses the declared amount first, and later only what HR accepted", () => {
    const all: [Partial<DeclaredItem>, string, string][] = [[{}, "100000", "0"], [{ status: "PROOF_SENT" }, "100000", "0"], [{ status: "ACCEPTED", accepted: D(60000) }, "60000", "60000"], [{ status: "REJECTED", accepted: D(0) }, "0", "0"]]
    for (const [i, before, after] of all) expect([amountOf(item(i), false).toString(), amountOf(item(i), true).toString()]).toEqual([before, after])
    expect(["2026-12", "2027-01", "2027-03"].map((m) => onlyAccepted(m, "2027-01-31"))).toEqual([false, true, true])
    expect([onlyAccepted("2027-01", null), onlyAccepted("2027-04", "2027-01-31")]).toEqual([false, false]) // the dates of last year
  })
  it("splits accepted rent over its months", () => {
    const rent = item({ section: "RENT", declared: D(60000), accepted: D(30000), status: "ACCEPTED", details: { from: "2026-04", to: "2026-06", city: "Pune" } })
    expect(claimsOf([rent, item({ section: "OLD_CODE" })], true, () => true, () => ["2026-04", "2026-05", "2026-06"])).toEqual({ claims: [], rent: ["2026-04", "2026-05", "2026-06"].map((month) => ({ month, rent: "10000.00", metro: true })) })
  })
})
