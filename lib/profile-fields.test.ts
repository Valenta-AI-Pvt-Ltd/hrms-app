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

describe("parseRows: several roles at one company", () => {
  const roles = JSON.stringify([
    { jobTitle: "Manager", fromDate: "2022-01-01", toDate: "", description: "Leads the team" },
    { jobTitle: "Developer", fromDate: "2020-01-01", toDate: "2021-12-31", description: "" },
  ])
  it("keeps the roles in order and works out the company's title and dates from them", () => {
    const r = parseRows("workExperience", [{ companyName: "Valenta", roles, jobTitle: "old", description: "old notes" }])
    if (!r.ok) throw new Error(r.message)
    const v = r.value[0].values
    expect(JSON.parse(String(v.roles)).map((x: { jobTitle: string }) => x.jobTitle)).toEqual(["Developer", "Manager"])
    expect([v.jobTitle, v.fromDate, v.toDate, v.description]).toEqual(["Manager", "2020-01-01", null, null])
  })
  it("names the row of a role that is wrong", () => {
    const bad = JSON.stringify([{ jobTitle: "", fromDate: "2020-01-01" }])
    expect(parseRows("workExperience", [{ companyName: "Valenta", roles: bad }])).toEqual({ ok: false, message: "Work experience, row 1: Role 1: enter the job title" })
  })
  it("leaves an entry without roles as it was", () => {
    const r = parseRows("workExperience", [{ companyName: "Old Co", roles: "", jobTitle: "Analyst", fromDate: "2015-01-01", toDate: "2016-01-01", description: "Reports" }])
    if (!r.ok) throw new Error(r.message)
    expect(r.value[0].values).toMatchObject({ roles: null, jobTitle: "Analyst", fromDate: "2015-01-01", toDate: "2016-01-01", description: "Reports" })
  })
  it("gives the same text for the same roles, so an untouched entry is not a change", () => {
    const once = parseRows("workExperience", [{ companyName: "Valenta", roles }])
    if (!once.ok) throw new Error(once.message)
    const again = parseRows("workExperience", [{ companyName: "Valenta", roles: String(once.value[0].values.roles) }])
    if (!again.ok) throw new Error(again.message)
    expect(again.value[0].values).toEqual(once.value[0].values)
  })
  it("refuses roles it cannot read", () => {
    expect(parseRows("workExperience", [{ companyName: "Valenta", roles: "{not json" }]).ok).toBe(false)
  })
})

it("ageOn counts full years", () => {
  const born = new Date("1996-12-16")
  expect(ageOn(born, new Date("2026-12-15"))).toBe(29)
  expect(ageOn(born, new Date("2026-12-16"))).toBe(30)
})
