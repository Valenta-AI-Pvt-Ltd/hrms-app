import { describe, expect, it } from "vitest"
import { ageOn, parseProfile, parseRows } from "./profile-fields"

describe("parseProfile", () => {
  it("ignores what an employee may not change", () => {
    const r = parseProfile({ currentAddress: " 12 Park Road ", pipStartDate: "2026-01-01", passportNumber: "X1", unknown: "x" }, "own")
    expect(r).toEqual({ ok: true, value: { currentAddress: "12 Park Road" } })
  })
  it("turns empty into null and keeps absent details absent", () => {
    expect(parseProfile({ noticePeriod: "  " }, "hr")).toEqual({ ok: true, value: { noticePeriod: null } })
  })
  it("refuses bad dates, phones and long text", () => {
    expect(parseProfile({ pipStartDate: "2026-02-30" }, "hr").ok).toBe(false)
    expect(parseProfile({ workPhone: "12" }, "hr").ok).toBe(false)
    expect(parseProfile({ passportNumber: "x".repeat(41) }, "hr").ok).toBe(false)
  })
  it("refuses an end before its start", () => {
    expect(parseProfile({ pipStartDate: "2026-03-02", pipEndDate: "2026-03-01" }, "hr")).toEqual({
      ok: false,
      message: "PIP end date cannot be before the PIP start date",
    })
    expect(parseProfile({ pipStartDate: "2026-03-02", pipEndDate: "2026-03-02" }, "hr").ok).toBe(true)
  })
})

describe("parseRows", () => {
  it("needs the main detail and names the row", () => {
    const r = parseRows("education", [{ school: "A" }, { degree: "BSc" }])
    expect(r).toEqual({ ok: false, message: "Education, row 2: School name is required" })
  })
  it("checks from and to", () => {
    expect(parseRows("workExperience", [{ companyName: "A", fromDate: "2020-01-01", toDate: "2019-01-01" }]).ok).toBe(false)
  })
  it("limits the number of rows", () => {
    expect(parseRows("dependents", Array.from({ length: 31 }, () => ({ name: "A" }))).ok).toBe(false)
  })
})

it("ageOn counts full years", () => {
  const born = new Date("1996-12-16")
  expect(ageOn(born, new Date("2026-12-15"))).toBe(29)
  expect(ageOn(born, new Date("2026-12-16"))).toBe(30)
})
