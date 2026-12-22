import { describe, expect, it } from "vitest"
import { dayIn, deskShowing, filtersInUse, fitsFilters, maySeeRequest, momentOf, readRequestFilters, wallTime, type Filterable } from "@/lib/hr-desk"

describe("who sees a request", () => {
  const who = (isHr: boolean, isSelf: boolean, isAbove: boolean) => ({ isHr, isSelf, isAbove })
  it("hides private requests only from the managers", () => {
    for (const w of [who(true, false, false), who(false, true, false), who(false, false, true)]) expect(maySeeRequest(w, false)).toBe(true)
    expect(maySeeRequest(who(true, false, false), true)).toBe(true)
    expect(maySeeRequest(who(false, true, false), true)).toBe(true)
    expect(maySeeRequest(who(false, false, true), true)).toBe(false)
    expect(maySeeRequest(who(false, false, false), false)).toBe(false)
  })
  it("offers all data only to HR", () => {
    expect(deskShowing(true)[0]).toBe("all")
    expect(deskShowing(false)).toEqual(["team_me", "team", "direct", "me"])
    expect(readRequestFilters({ showing: "all" }, false).showing).toBe("team_me")
    expect(readRequestFilters({}, true).showing).toBe("all")
  })
})

describe("filters", () => {
  const row: Filterable = {
    person: { name: "Esha Mehta", code: "7110", email: "esha@example.test" },
    raisedDay: "2026-12-10", addedDay: "2026-12-11", description: "Please add my lapsed leave", category: "Leave", priority: null, file: null,
    status: "COMPLETED", respondedById: "u1", respondedBy: "Hema Rao", resolution: "9 days credited", rating: 4, proposedSolution: null,
  }
  const fits = (sp: Record<string, string>) => fitsFilters(row, readRequestFilters(sp, true))

  it("ignores what is not allowed", () => {
    const f = readRequestFilters({ category: "Leave,Nonsense", status: "toString", raisedFrom: "2026-02-31", q: ["a", "b"], page: "-3", size: "7", file: "maybe", rating: "high,constructor" }, true)
    expect(f).toMatchObject({ category: ["Leave"], status: [], raisedFrom: "", q: "", page: 1, size: 25, file: "any", rating: ["high"] })
    expect(filtersInUse(f)).toBe(2)
    expect(filtersInUse(readRequestFilters({ raisedFrom: "2026-01-01", raisedTo: "2026-02-01", file: "no" }, true))).toBe(2)
    expect(filtersInUse(readRequestFilters({ q: "x", showing: "me" }, true))).toBe(0)
  })
  it("checks every column", () => {
    const yes: Record<string, string>[] = [
      {}, { q: "mehta 7110" }, { q: "credited" }, { q: "hema" }, { code: "#711" }, { raisedFrom: "2026-12-10", raisedTo: "2026-12-10" }, { addedFrom: "2026-12-11" },
      { description: "lapsed please" }, { category: "Leave,Payroll" }, { priority: "High,Not set" }, { file: "no" }, { by: "u1" }, { resolution: "credited" }, { rating: "high" }, { solution: "no" },
    ]
    const no: Record<string, string>[] = [
      { q: "ravi" }, { code: "9" }, { raisedFrom: "2026-12-11" }, { raisedTo: "2026-12-09" }, { addedTo: "2026-12-10" }, { description: "payroll" }, { category: "Payroll" },
      { priority: "High" }, { file: "yes" }, { by: "u2" }, { resolution: "refused" }, { rating: "none,low,middle" }, { solution: "yes" },
    ]
    for (const sp of yes) expect([sp, fits(sp)]).toEqual([sp, true])
    for (const sp of no) expect([sp, fits(sp)]).toEqual([sp, false])
  })
})

describe("date and time", () => {
  it("reads the clock of the person's time zone", () => {
    expect(momentOf("2026-12-17T13:42", "Asia/Kolkata")?.toISOString()).toBe("2026-12-17T08:12:00.000Z")
    expect(momentOf("2026-07-01T09:00", "America/New_York")?.toISOString()).toBe("2026-07-01T13:00:00.000Z")
    // The night the clocks go back in New York
    expect(momentOf("2026-11-01T23:30", "America/New_York")?.toISOString()).toBe("2026-11-02T04:30:00.000Z")
    for (const bad of ["", "2026-02-31T10:00", "2026-12-17T25:00", "2026-12-17"]) expect(momentOf(bad, "Asia/Kolkata")).toBeNull()
  })
  it("goes there and back, and knows the day", () => {
    const m = new Date("2026-12-17T20:00:00Z")
    expect(wallTime("Asia/Kolkata", m)).toBe("2026-12-18T01:30")
    expect(momentOf(wallTime("Asia/Kolkata", m), "Asia/Kolkata")).toEqual(m)
    expect(dayIn("Asia/Kolkata", m)).toBe("2026-12-18")
  })
})
