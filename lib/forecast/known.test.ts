import { describe, expect, it } from "vitest"
import { build, withKnown } from "@/lib/forecast/build"
import type { Point } from "@/lib/forecast/types"
import { attritionKnown, headcountKnown, knownMoves, leaveKnown } from "@/lib/forecast/known"
import type { Group } from "@/server/forecasting/make"
import type { Person } from "@/server/analytics/scope"

const isActive = (p: Person) => ["ACTIVE", "ON_LEAVE", "NOTICE_PERIOD"].includes(p.status)

/* Facts already in the app (booked joiners, last working days, approved leave) and how they move a forecast. */

const today = new Date("2026-06-17T00:00:00Z")
const ends = Array.from({ length: 4 }, (_, i) => new Date(Date.UTC(2026, 7 + i, 0))) // July to October
const a = (value: number) => ({ value, low80: value - 2, high80: value + 2, low95: value - 4, high95: value + 4 })
const d = (s: string) => new Date(`${s}T00:00:00Z`)
const person = (o: Partial<Person> & { id: string }) => ({ status: "ACTIVE", joinDate: d("2020-01-01"), exitDate: null, departmentId: null, profile: null, ...o }) as unknown as Person

describe("moving a forecast by what is known", () => {
  it("shifts the value and its range, and never goes below what is certain", () => {
    const [x, y] = withKnown([a(100), a(10)], { shift: [3, 3], floor: [undefined as never, 20], note: "" })
    expect(x).toMatchObject({ value: 103, low80: 101, high80: 105, low95: 99, high95: 107 })
    expect(y).toMatchObject({ value: 20, low80: 20, low95: 20 })
    expect(y.high80).toBeGreaterThanOrEqual(y.value)
    expect(y.high95).toBeGreaterThanOrEqual(y.high80)
    expect(withKnown([a(5)], null)).toEqual([a(5)])
  })
  it("says so in the explanation and marks the stored forecast", () => {
    const months: Point[] = Array.from({ length: 20 }, (_, i) => ({ day: new Date(Date.UTC(2026, 5 - 20 + i + 1, 0)).toISOString().slice(0, 10), value: 50 + i }))
    const r = build("headcount", months, ends.map((e) => e.toISOString().slice(0, 10)), { today, known: (ahead) => ({ shift: ahead.map(() => 5), note: "Five booked." }) })
    const plain = build("headcount", months, ends.map((e) => e.toISOString().slice(0, 10)), { today })
    if (r.status !== "READY" || plain.status !== "READY") throw new Error("expected forecasts")
    expect(r.result.known).toBe(true)
    expect(plain.result.known).toBeUndefined()
    expect(r.result.ahead[0].value - plain.result.ahead[0].value).toBeCloseTo(5, 0)
    expect(r.result.explain.find((e) => e.question === "What does it know already?")?.answer).toBe("Five booked.")
  })
})

describe("headcount", () => {
  it("counts only what goes beyond a usual month, and keeps it in the months after", () => {
    // The forecast grows 2 a month while 1 usually leaves: 3 usually join
    const ahead = [102, 104, 106, 108], usual = [1, 1, 1, 1]
    const k = headcountKnown(ahead, 100, usual, [{ joining: 8, leaving: 0 }, { joining: 2, leaving: 3 }, { joining: 0, leaving: 0 }, { joining: 0, leaving: 0 }], ends)!
    expect(k.shift).toEqual([5, 3, 3, 3])
    expect(k.note).toMatch(/10 people joining and 3 people leaving/)
    expect(k.note).toMatch(/\+3 by October 2026/)
  })
  it("changes nothing when the facts fit a usual month", () => {
    expect(headcountKnown([102, 104], 100, [1, 1], [{ joining: 3, leaving: 1 }, { joining: 1, leaving: 0 }], ends)).toBeNull()
  })
  it("finds joiners and leavers per month, and tells a manager only exits that happened", () => {
    const people = [
      person({ id: "a", joinDate: d("2026-07-01") }), // converted early, starts in July
      person({ id: "b", profile: { lastWorkingDay: d("2026-08-14") } as never }), // resigned
      person({ id: "c", status: "EXITED", exitDate: d("2026-06-03") } as never), // left this month already
    ]
    const joiners = [{ joiningDate: d("2026-07-20"), reportingManagerId: "m" }, { joiningDate: d("2026-07-21"), reportingManagerId: "other" }]
    const months = [new Date(Date.UTC(2026, 6, 0)), ...ends.slice(0, 2)] // June, July, August
    const company: Group = { key: "company", company: true, people, managers: new Set() }
    const team: Group = { key: "team:m", company: false, people, managers: new Set(["m"]) }
    expect(knownMoves(company, joiners, months, today, isActive)).toEqual([{ joining: 0, leaving: 1 }, { joining: 3, leaving: 0 }, { joining: 0, leaving: 1 }])
    expect(knownMoves(team, joiners, months, today, isActive)).toEqual([{ joining: 0, leaving: 1 }, { joining: 2, leaving: 0 }, { joining: 0, leaving: 0 }])
  })
})

describe("people leaving and leave", () => {
  it("never forecasts fewer people leaving than are known to leave", () => {
    const k = attritionKnown([{ joining: 0, leaving: 0 }, { joining: 0, leaving: 3 }], ends)!
    expect(k.floor).toEqual([0, 3])
    expect(k.note).toMatch(/^3 people already have a last working day .* August 2026/)
    expect(attritionKnown([{ joining: 2, leaving: 0 }], ends)).toBeNull()
  })
  it("never forecasts less leave than is approved already", () => {
    const k = leaveKnown([20, 20, 20], [5, 31, 0])!
    expect(k.floor).toEqual([5, 31, 0])
    expect(k.note).toMatch(/36 days .* In 1 week that is more than usual/)
    expect(leaveKnown([20], [0])).toBeNull()
  })
})
