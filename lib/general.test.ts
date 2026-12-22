import { describe, expect, it } from "vitest"
import { dayFrom, durationText, isCurrent, readAllocationFilters, reasonFrom, reasonFromCell, rejoinFrom, rejoinShare, statusFrom } from "./general"

describe("General rules", () => {
  it("writes how long an allocation runs", () => {
    expect(durationText("2022-04-18", null, "2026-12-19")).toBe("4 yrs 8 mos")
    expect(durationText("2026-01-01", "2026-03-31", "2026-12-19")).toBe("2 mos")
    expect(durationText("2026-12-10", null, "2026-12-19")).toBe("10 days")
    expect(durationText("2026-12-19", null, "2026-12-19")).toBe("1 day")
    expect(durationText("2025-12-19", null, "2026-12-19")).toBe("1 yr")
    expect(durationText("2027-01-01", null, "2026-12-19")).toBe("Not started")
  })

  it("knows the current allocation", () => {
    expect(isCurrent({ start: "2026-01-01", end: null }, "2026-12-19")).toBe(true)
    expect(isCurrent({ start: "2026-01-01", end: "2026-12-19" }, "2026-12-19")).toBe(true)
    expect(isCurrent({ start: "2026-01-01", end: "2026-12-18" }, "2026-12-19")).toBe(false)
    expect(isCurrent({ start: "2027-01-01", end: null }, "2026-12-19")).toBe(false)
  })

  it("reads what people write in an import file", () => {
    expect(["Allocated - Full Time", "allocated – part time", "On Bench", "NA", "Unallocated", "Contract"].map(statusFrom)).toEqual(["full_time", "part_time", "bench", "bench", "bench", null])
    expect(["Better opportunity", "compensation", "Personal / family", "Personal", "Higher Studies", "Other", "Boredom", "Family", "Higher salary", "Otherwise happy, moved for family", "Comp", "Better"].map(reasonFrom)).toEqual(["better_opportunity", "compensation", "personal", "personal", "higher_studies", "other", null, "personal", null, null, null, null])
    expect(reasonFromCell("Higher salary")).toEqual({ reason: "other", other: "Higher salary" })
    expect(reasonFromCell("Otherwise happy, moved for family")).toEqual({ reason: "other", other: "Otherwise happy, moved for family" })
    expect(reasonFromCell("Relocation")).toEqual({ reason: "relocation", other: null })
    expect(["Yes", "no", " Maybe ", "Perhaps"].map(rejoinFrom)).toEqual(["yes", "no", "maybe", null])
    expect(["15-Jan-2027", "2027-01-15", "15/01/2027", "15 January 2027", "31-Feb-2027", "Jan 15", ""].map(dayFrom)).toEqual(["2027-01-15", "2027-01-15", "2027-01-15", "2027-01-15", null, null, null])
  })

  it("counts the share of Yes among the answers given", () => {
    expect(rejoinShare([])).toBeNull()
    expect(rejoinShare([null, null])).toBeNull()
    expect(rejoinShare(["yes", "no", "maybe", null])).toBe(33)
  })

  it("keeps only allowed choices from the address", () => {
    const f = readAllocationFilters({ showing: "all", status: "bench,boss", region: "AU,Mars", current: "soon", page: "-3", size: "7" }, false)
    expect([f.showing, f.status, f.region, f.current, f.page, f.size]).toEqual(["team_me", ["bench"], ["AU", "Mars"], "all", 1, 25])
    expect(readAllocationFilters({ showing: "all" }, true).showing).toBe("all")
  })
})
