import { describe, expect, it } from "vitest"
import { importMonthInput, monthInput } from "./inputs"
import { stateOf, usualDates, wrongDates } from "./months"

describe("Payroll months", () => {
  it("knows if inputs are open", () => {
    expect(stateOf("OPEN", "2027-04-25", "2027-04-25")).toBe("OPEN") // the last day still counts
    expect(stateOf("OPEN", "2027-04-25", "2027-04-26")).toBe("PAST_CUTOFF")
    expect(stateOf("INPUTS_CLOSED", "2027-04-25", "2027-04-01")).toBe("CLOSED")
    expect(stateOf("CLOSED", "2027-04-25", "2027-04-01")).toBe("DONE")
  })
  it("suggests dates, also for short months and over the year end", () => {
    expect(usualDates("2027-04", 25, 1)).toEqual({ cutoffDate: "2027-04-25", payDate: "2027-05-01" })
    expect(usualDates("2027-02", 31, 31)).toEqual({ cutoffDate: "2027-02-28", payDate: "2027-03-31" })
    expect(usualDates("2027-12", 25, 7)).toEqual({ cutoffDate: "2027-12-25", payDate: "2028-01-07" })
  })
  it("refuses dates in the wrong order", () => {
    expect(wrongDates("2027-04", "2027-04-25", "2027-05-01")).toBeNull()
    expect(wrongDates("2027-04", "2027-05-02", "2027-05-05")).toBeNull()
    expect(wrongDates("2027-04", "2027-03-31", "2027-05-01")?.field).toBe("cutoffDate")
    expect(wrongDates("2027-04", "2027-04-25", "2027-04-24")?.field).toBe("payDate")
    expect(wrongDates("2027-04", "2027-04-25", "2027-06-01")?.field).toBe("payDate")
  })
  it("takes an amount or hours, never both, none or zero", () => {
    const ok = (more: object) => monthInput.safeParse({ periodId: "p", employeeId: "e", componentId: "c", note: "Bonus", ...more }).success
    expect([ok({ amount: "500" }), ok({ hours: "7.5" }), ok({}), ok({ amount: "5", hours: "5" }), ok({ amount: "0.00" }), ok({ amount: "-5" }), ok({ hours: "0" })]).toEqual([true, true, false, false, false, false, false])
  })
  it("reads amounts from a file as people write them", () => {
    const r = importMonthInput.parse({ periodId: "p", dryRun: true, rows: [{ employeecode: "E1", component: "Bonus", amount: "₹ 1,25,000.50", hours: "", reason: "Yearly" }] })
    expect(r.rows[0]).toMatchObject({ amount: "125000.50", hours: undefined })
  })
})
