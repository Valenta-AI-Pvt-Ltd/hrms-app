import { describe, expect, it } from "vitest"
import { contextFor } from "./calendar"
import { COMP_OFF_CODE, leaveDays, shareCredits } from "./leave-credits"
import { availableToKeep, carryFor, entitled } from "./leave-math"

const d = (s: string) => new Date(`${s}T00:00:00Z`)
const who = { employeeId: "e", leaveTypeId: "t" }
const credit = (id: string, days: number, startsOn: string, validUntil: string, more = {}) => ({ id, days, startsOn: d(startsOn), validUntil: d(validUntil), ...who, ...more })
// So many days in a row, from this day
const leave = (from: string, days: number, more = {}) => ({ days: Array.from({ length: days }, (_, i) => ({ day: new Date(d(from).getTime() + i * 86400000), part: 1 })), ...who, ...more })
const left = (...a: Parameters<typeof shareCredits>) => Object.fromEntries(shareCredits(...a).map((c) => [c.id, [c.taken, c.left]]))

describe("shareCredits", () => {
  it("uses the days that end first, and the normal balance after them", () => {
    const credits = [credit("late", 2, "2026-12-01", "2027-03-31"), credit("soon", 1, "2026-12-01", "2026-12-31")]
    expect(left(credits, [leave("2026-12-10", 2)], d("2026-12-16"))).toEqual({ soon: [1, 0], late: [1, 1] })
    expect(left(credits, [leave("2026-12-10", 9)], d("2026-12-16"))).toEqual({ soon: [1, 0], late: [2, 0] })
  })
  it("only for leave between its dates, of the same person and type", () => {
    const c = [credit("a", 2, "2026-12-10", "2026-12-20")]
    for (const l of [leave("2026-12-09", 1), leave("2026-12-21", 1), leave("2026-12-15", 1, { employeeId: "x" }), leave("2026-12-15", 1, { leaveTypeId: "x" })])
      expect(left(c, [l], d("2026-12-16"))).toEqual({ a: [0, 2] })
    expect(left(c, [leave("2026-12-20", 1)], d("2026-12-20"))).toEqual({ a: [1, 1] })
  })
  it("only for the days of a leave that are between its dates", () => {
    const c = [credit("a", 3, "2026-12-10", "2026-12-18")]
    expect(left(c, [leave("2026-12-18", 4)], d("2026-12-16"))).toEqual({ a: [1, 2] })
    expect(left(c, [leave("2026-12-08", 4)], d("2026-12-16"))).toEqual({ a: [2, 1] })
  })
  it("nothing is left after the last day, and what was taken stays", () => {
    expect(left([credit("a", 2, "2026-12-10", "2026-12-20")], [leave("2026-12-15", 1)], d("2026-12-21"))).toEqual({ a: [1, 0] })
  })
  it("counts the taken days in the year of the leave", () => {
    const [c] = shareCredits([credit("a", 3, "2026-12-10", "2027-02-20")], [leave("2026-12-15", 1), leave("2027-01-15", 1)], d("2026-12-16"))
    expect([...c.takenIn]).toEqual([[2026, 1], [2027, 1]])
  })
})

describe("balance with extra days", () => {
  const b = { allocated: 12, carried: 0, used: 2, pending: 0, creditUsed: 1, creditLeft: 2 }
  it("counts them, but never carries open ones into the next year", () => {
    expect(entitled(b)).toBe(15)
    expect(availableToKeep(b)).toBe(11)
    expect(carryFor({ carryForward: true, maxCarry: null }, b)).toBe(11)
  })
})

it("gives comp off a code that HR can save again in Settings", () => {
  expect(COMP_OFF_CODE).toMatch(/^[A-Z0-9]{1,10}$/) // the rule in server/actions/leave-types.ts
})

describe("leaveDays", () => {
  const calendar = (holidays: string[] = []) => contextFor({ weekendDays: [0, 6], holidays: holidays.map((date) => ({ date, name: "x", locationId: null, isOptional: false })) }, null)
  const days = (...a: Parameters<typeof leaveDays>) => leaveDays(...a).map((x) => [x.day.toISOString().slice(8, 10), x.part])
  it("are the working days", () => {
    expect(days(calendar(), d("2026-12-18"), d("2026-12-23"), 4)).toEqual([["18", 1], ["21", 1], ["22", 1], ["23", 1]])
    expect(days(calendar(["2026-12-22"]), d("2026-12-18"), d("2026-12-23"), 3)).toEqual([["18", 1], ["21", 1], ["23", 1]])
  })
  it("can be half a day, and keep their number when a holiday was added later", () => {
    expect(days(calendar(), d("2026-12-18"), d("2026-12-18"), 0.5)).toEqual([["18", 0.5]])
    expect(days(calendar(["2026-12-18"]), d("2026-12-17"), d("2026-12-18"), 2)).toEqual([["17", 1], ["18", 1]])
  })
})
