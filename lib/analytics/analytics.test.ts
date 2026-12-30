import { describe, expect, it } from "vitest"
import { hasPermission, type Role } from "@/lib/rbac"
import { insights } from "./insights"
import { averageHeadcount, headcountOn, movement, steps, TENURE, topGroups } from "./people"
import { daysIn, readFilters, readPeriod } from "./period"
import { change, csvRows, type View } from "./view"

const d = (s: string) => new Date(`${s}T00:00:00Z`)
const p = (join: string | null, exit: string | null = null) => ({ joinDate: join ? d(join) : null, exitDate: exit ? d(exit) : null })
const today = d("2026-12-30")

describe("the period", () => {
  it("compares with as many days just before", () => {
    const x = readPeriod({ period: "7" }, today)
    expect([x.from, x.to, x.before.from, x.before.to]).toEqual([d("2026-12-24"), today, d("2026-12-17"), d("2026-12-23")])
    expect(readPeriod({ period: "last" }, today)).toMatchObject({ from: d("2026-11-01"), to: d("2026-11-30") })
  })
  it("falls back to 30 days for dates that are wrong, too long, turned around or in the future", () => {
    for (const [from, to] of [["2026-02-30", "2026-03-01"], ["2024-01-01", "2026-01-01"], ["2026-12-05", "2026-12-01"], ["2026-12-01", "2027-01-05"], ["x", "y"]])
      expect(daysIn(readPeriod({ period: "own", from, to }, today))).toBe(30)
    expect(daysIn(readPeriod({ period: "own", from: "2026-12-01", to: "2026-12-03" }, today))).toBe(3)
  })
  it("shows a picked month or year, and compares with the one before", () => {
    const feb = readPeriod({ period: "m", month: "2024-02" }, today)
    expect([feb.preset, feb.from, feb.to, feb.before.from, feb.before.to]).toEqual(["m", d("2024-02-01"), d("2024-02-29"), d("2024-01-01"), d("2024-01-29")])
    const mar = readPeriod({ period: "m", month: "2026-03" }, today) // 31 days, February has 28
    expect([mar.before.from, mar.before.to]).toEqual([d("2026-02-01"), d("2026-02-28")])
    expect(readPeriod({ period: "m", month: "2026-12" }, today)).toMatchObject({ from: d("2026-12-01"), to: today, before: { from: d("2026-11-01"), to: d("2026-11-30") } })
    const y = readPeriod({ period: "y", year: "2025" }, today)
    expect([y.from, y.to, y.before.from, y.before.to]).toEqual([d("2025-01-01"), d("2025-12-31"), d("2024-01-01"), d("2024-12-30")])
    expect(readPeriod({ period: "y", year: "2026" }, today)).toMatchObject({ from: d("2026-01-01"), to: today })
  })
  it("falls back to 30 days for a month or year in the future, too far back, or not a month", () => {
    for (const asked of [{ period: "m", month: "2027-01" }, { period: "m", month: "2026-13" }, { period: "m", month: "2010-05" }, { period: "m" }, { period: "y", year: "2027" }, { period: "y", year: "2016" }, { period: "y", year: "20x5" }])
      expect(readPeriod(asked, today).preset).toBe("30")
  })
  it("drops filter values that are not ids", () => expect(readFilters({ department: "a' or 1=1", location: ["loc1", "x"], type: "BOSS" })).toEqual({ department: "", location: "loc1", manager: "", type: "" }))
})

describe("headcount and leaving", () => {
  // 10 people at the start of December; one leaves on the 10th (last day), two join
  const people = [...Array.from({ length: 9 }, () => p("2024-01-01")), p("2024-01-01", "2026-12-10"), p("2026-12-05"), p("2026-12-11")]
  it("counts the last day as a day of work", () => {
    expect([d("2026-12-04"), d("2026-12-10"), d("2026-12-11")].map((x) => headcountOn(people, x))).toEqual([10, 11, 11])
  })
  it("works out growth, retention and the yearly attrition rate", () => {
    const m = movement(people, d("2026-12-01"), d("2026-12-31"))
    expect(m).toMatchObject({ before: 10, now: 11, growth: 10, retention: 90, average: 10.5 })
    expect(m.attrition).toBeCloseTo((1 / 10.5) * 100 * (365 / 31))
  })
  it("averages the month ends of a longer period, and has no rate without anybody", () => {
    expect(averageHeadcount([p("2026-02-15")], d("2026-01-01"), d("2026-03-31"))).toBe((0 + 0 + 1 + 1) / 4)
    expect(movement([], d("2026-01-01"), d("2026-01-31"))).toMatchObject({ growth: null, retention: null, attrition: null })
  })
  it("groups values", () => {
    expect(steps([0.5, 1, 4.9, 30], TENURE).map((s) => s.count)).toEqual([1, 1, 0, 1, 0, 1])
    expect(topGroups([1, 5, 3, 2, 0].map((count, i) => ({ label: `d${i}`, count })), 3)).toEqual([{ label: "d1", count: 5 }, { label: "d2", count: 3 }, { label: "Other", count: 3 }])
  })
})

describe("words", () => {
  it("says a change, and whether it is good only when that is clear", () => {
    const f = { id: "x", label: "x", unit: "percent" as const, value: 88, previous: 92 }
    expect(change({ ...f, better: "up" })).toEqual({ text: "4 points lower than before", tone: "bad" })
    expect(change(f)?.tone).toBe("none")
    expect(change({ ...f, previous: null })).toBeNull()
  })
  it("puts everything on the page into the file, and says what is hidden", () => {
    const v: View = { notes: [], figures: [{ id: "a", label: "Headcount", value: 3, unit: "people" }], charts: [{ id: "c", title: "Gender", sub: "", kind: "donut", unit: "people", series: [{ key: "count", name: "People" }], rows: [{ label: "Women", count: 2 }], hidden: "Too small" }] }
    expect(csvRows(v)).toEqual([["Figures", "Headcount", "Value", 3, "people"], ["Gender", "", "Not shown", "Too small", ""]])
  })
  it("says nothing when nothing stands out, and never more than five things", () => {
    expect(insights({ days: "the previous 30 days" })).toEqual([])
    const all = insights({
      days: "the previous 30 days", attendance: { now: 80, before: 90, workingDays: 20, workingDaysBefore: 20 }, absence: 4, departments: [{ name: "Support", people: 12, absence: 9 }, { name: "Tiny", people: 3, absence: 50 }],
      requests: { now: 40, before: 20 }, exits: { now: 5, before: 2 }, shrinking: [{ name: "Finance", before: 20, now: 17, joined: 0 }], waiting: { late: 6, days: 3 }, away: { day: "14 Jan", team: "Sales", away: 6, people: 24 },
    })
    expect(all).toHaveLength(5)
    expect(all.map((i) => i.text).join()).not.toContain("Tiny")
  })
})

describe("permissions of analytics and forecasting", () => {
  const roles: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER", "MANAGER", "EMPLOYEE"]
  it.each([
    ["analytics.view", "11110"], ["analytics.personal.view", "11111"], ["analytics.recruitment.view", "11100"], ["analytics.sensitive.view", "11100"], ["analytics.payroll.view", "10000"], ["analytics.configure", "11000"],
    ["forecasting.view", "11110"], ["forecasting.attrition.view", "11100"], ["forecasting.run", "11000"], ["forecasting.configure", "10000"], ["forecasting.scenario.run", "11100"], ["forecasting.payroll.view", "10000"],
  ])("%s", (name, want) => expect(roles.map((r) => Number(hasPermission(r, name))).join("")).toBe(want))
})
