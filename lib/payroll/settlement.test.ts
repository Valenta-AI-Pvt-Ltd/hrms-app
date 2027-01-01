import { describe, expect, it } from "vitest"
import { differences, totalOf } from "./arrears"
import { D } from "./money"
import { RULE_DATA } from "./rule-data"
import type { RuleValue } from "./rules"
import { dailyPay, daysParts, dueDay, gratuity, service, type GratuityCase } from "./settlement"

const rule = RULE_DATA.find((r) => r.code === "GRATUITY")!.value as RuleValue<"GRATUITY">
const pays = (joined: string, left: string, kind: GratuityCase = "USUAL", wages = 26000) => gratuity({ joined, left, wages: D(wages), kind }, rule)?.amount.toString() ?? null
const c = (code: string, wageClass: "WAGE" | "EXCLUDED") => ({ code, name: code, kind: "EARNING" as const, taxable: true, wageClass, reducedByLop: true })

describe("arrears", () => {
  const a = (code: string, amount: string) => ({ code, amount: D(amount) }), of = (d: ReturnType<typeof differences>) => d.map((x) => [x.code, x.old.toString(), x.new.toString()])
  it("is the new amount less everything already paid for that month", () => {
    const d = differences([a("BASIC", "60000"), a("HRA", "30000")], [a("BASIC", "50000"), a("BASIC", "4000"), a("HRA", "30000")])
    expect([of(d), totalOf(d).toString()]).toEqual([[["BASIC", "54000", "60000"]], "6000"])
  })
  it("takes back what was too much, and a component that is gone", () => {
    expect(totalOf(differences([a("BASIC", "40000")], [a("BASIC", "50000"), a("MEAL", "2000.50")])).toString()).toBe("-12000.5")
  })
})

describe("gratuity", () => {
  it("counts completed years, the last day included, and a rest above six months", () => {
    expect(service("2020-04-01", "2025-03-31", 6)).toEqual({ years: 5, more: false })
    expect(service("2020-04-01", "2025-03-30", 6)).toEqual({ years: 4, more: true })
    expect(service("2020-04-01", "2025-09-30", 6)).toEqual({ years: 5, more: false }) // exactly six months
    expect(service("2020-04-01", "2025-10-01", 6)).toEqual({ years: 5, more: true })
    expect(service("2020-02-29", "2025-02-28", 6).years).toBe(5)
  })
  it("is 15 / 26 of the wages for each year, after five years", () => {
    expect([pays("2020-04-01", "2025-03-31"), pays("2020-04-01", "2025-03-30"), pays("2020-04-01", "2025-10-01")]).toEqual(["75000", null, "90000"])
  })
  it("comes earlier for a fixed term, death and disability", () => {
    expect([pays("2024-04-01", "2025-03-31", "FIXED_TERM"), pays("2024-04-01", "2025-03-30", "FIXED_TERM"), pays("2024-04-01", "2024-11-30", "DEATH_OR_DISABILITY"), pays("2024-04-01", "2024-05-01", "DEATH_OR_DISABILITY")]).toEqual(["15000", null, "15000", null])
  })
  it("stops at the limit", () => { expect(pays("2000-04-01", "2025-03-31", "USUAL", 500000)).toBe("2000000") })
})

describe("notice, leave and the due day", () => {
  it("uses the whole pay / 30 for notice and the wages / 26 for leave", () => {
    const d = dailyPay([{ component: c("BASIC", "WAGE"), amount: D(75000) }, { component: c("HRA", "EXCLUDED"), amount: D(37500) }])
    expect([d.wages, d.notice, d.leave].map(String)).toEqual(["75000", "3750", "2884.62"])
  })
  it("deducts days not served, pays days the company bought out", () => {
    const of = (noticeDays: string, leaveDays: string) => daysParts({ noticeDays, leaveDays, noticeRate: D(1000), leaveRate: D("333.33") }).map((p) => [p.code, p.amount.toString()])
    expect([of("10", "7.5"), of("-3", "0"), of("0", "0")]).toEqual([[["NOTICE_RECOVERY", "10000"], ["LEAVE_ENCASHMENT", "2499.98"]], [["NOTICE_PAY", "3000"]], []])
  })
  it("is due on the second working day after the last day", () => {
    const weekend = (d: string) => [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())
    expect([dueDay("2027-01-13", weekend), dueDay("2027-01-14", weekend), dueDay("2027-01-15", weekend)]).toEqual(["2027-01-15", "2027-01-18", "2027-01-19"])
  })
})
