import { describe, expect, it } from "vitest"
import { bigEnough, build } from "@/lib/forecast/build"
import type { Ahead, Point } from "@/lib/forecast/types"
import { chosenAhead, compared, cut, inShort, inside, reaches } from "@/lib/forecast/words"

const today = new Date("2026-06-17T00:00:00Z")
const months = (n: number, value: (i: number) => number): Point[] => Array.from({ length: n }, (_, i) => ({ day: new Date(Date.UTC(2026, 5 - n + i + 1, 0)).toISOString().slice(0, 10), value: value(i) }))
const next = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, 6 + i, 0)).toISOString().slice(0, 10))
const ahead = (day: string, value: number): Ahead => ({ day, value, low80: value - 1, high80: value + 1, low95: value - 2, high95: value + 2 })
const days = (n: number, skip: string[] = []) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 5, 17 + i))).filter((d) => d.getUTCDay() % 6).map((d) => d.toISOString().slice(0, 10)).filter((d) => !skip.includes(d)).map((d) => ahead(d, 90))

describe("building a forecast", () => {
  it("says what is missing and when it may be ready, and never makes a number up", () => {
    expect(build("headcount", months(9, () => 50), next, { today })).toEqual({ status: "NOT_ENOUGH", message: "There are 9 of the 12 months this forecast needs. It may be ready around September 2026." })
    const few = build("attrition", months(30, (i) => (i % 2 ? 1 : 0)), next, { today })
    expect(few).toMatchObject({ status: "NOT_ENOUGH", message: expect.stringMatching(/^15 people left in 30 months/) })
    expect(build("attendance", months(80, () => 90), next, { today, missing: 9 }).status).toBe("NOT_ENOUGH")
  })
  it("looks ahead at most half as far as it can look back", () => {
    const r = build("headcount", months(14, (i) => 50 + i), next, { today })
    expect(r.status === "READY" && r.result.ahead.length).toBe(7)
  })
  it("explains itself, and says so when a pattern cannot be known yet", () => {
    const r = build("headcount", months(20, (i) => 50 + i), next, { today })
    if (r.status !== "READY") throw new Error("expected a forecast")
    expect(r.result.explain).toHaveLength(7)
    expect(r.result.explain[2].answer).toBe("Headcount went from 50 to 69 in 20 months.")
    expect(r.result.explain[3].answer).toMatch(/needs at least 30 months/)
  })
  it("keeps groups that are too small out", () => {
    expect([bigEnough("headcount", false, 9), bigEnough("headcount", false, 10), bigEnough("attrition", false, 24), bigEnough("attrition", false, 25), bigEnough("attrition", true, 3)]).toEqual([false, true, false, true, true])
  })
})

describe("words", () => {
  const date = (d: string) => d
  it("counts days in calendar weeks, whatever holidays there are", () => {
    const list = days(30, ["2026-06-25"])
    expect(cut("attendance", list, 2).at(-1)!.day).toBe("2026-06-30")
    expect(reaches("attendance", list, 4)).toBe(true)
    expect(reaches("attendance", list, 8)).toBe(false)
    expect(chosenAhead("attendance", list, "8")).toBe(4) // a longer choice in the address is not followed
    expect(chosenAhead("attendance", [], "abc")).toBe(2)
  })
  it("gives the range with every number", () => {
    expect(inShort("headcount", [ahead("2026-06-30", 218.6)], date)).toBe("About 219 people by 2026-06-30, likely between 218 and 220.")
    expect(inShort("attendance", [ahead("2026-06-17", 91.25)], date)).toMatch(/About 91.3% .* between 90.3% and 92.3%/)
    expect(inShort("leave", [], date)).toBe("")
  })
  it("compares only days that have a real number", () => {
    const c = compared({ ahead: [ahead("2026-06-30", 10), ahead("2026-07-31", 10), ahead("2026-08-31", 10)] } as never, [{ day: "2026-06-30", value: 11 }, { day: "2026-07-31", value: 14 }])
    expect(c.map((p) => p.actual)).toEqual([11, 14])
    expect(inside(c)).toBe(1)
  })
})
