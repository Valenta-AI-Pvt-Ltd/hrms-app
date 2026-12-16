import { describe, expect, it } from "vitest"
import { mergeIntoSheet, minutesBetween, toQuarters } from "@/lib/time-log"

describe("time logs", () => {
  it("counts at least a minute and at most a day", () => {
    const t = (s: number) => new Date(Date.UTC(2026, 11, 16) + s * 1000)
    expect([minutesBetween(t(0), t(5)), minutesBetween(t(0), t(5400)), minutesBetween(t(0), t(3 * 86400)), minutesBetween(t(60), t(0))]).toEqual([1, 90, 1440, 1])
  })
  it("rounds to quarters of an hour", () => {
    expect([1, 7, 8, 60, 100].map(toQuarters)).toEqual([0.25, 0.25, 0.25, 1, 1.75])
  })
  it("adds logs to a timesheet once, and never lowers typed hours", () => {
    const sheet = [{ project: "A", date: "2026-12-14", hours: 5 }, { project: "B", date: "2026-12-14", hours: 1 }]
    const logs = [{ project: "A", date: "2026-12-14", minutes: 60 }, { project: "B", date: "2026-12-14", minutes: 70 }, { project: "B", date: "2026-12-14", minutes: 50 }, { project: "B", date: "2026-12-15", minutes: 30 }]
    const once = mergeIntoSheet(sheet, logs)
    expect(once).toEqual([
      { project: "A", date: "2026-12-14", hours: 5 },
      { project: "B", date: "2026-12-14", hours: 2 },
      { project: "B", date: "2026-12-15", hours: 0.5 },
    ])
    expect(mergeIntoSheet(once, logs)).toEqual(once)
  })
})
