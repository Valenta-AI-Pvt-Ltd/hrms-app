import { describe, expect, it } from "vitest"
import { clockMinutes, clockOf, duration, minutesBetween, momentAt, overlaps, stoppedTimer } from "@/lib/time-log"

const at = (s: string) => new Date(`2026-12-15T${s}Z`)

describe("time logs", () => {
  it("counts a timer as one minute to one day", () => {
    expect(minutesBetween(at("09:00:00"), at("09:00:05"))).toBe(1)
    expect(minutesBetween(at("09:00:00"), at("10:30:00"))).toBe(90)
    expect(minutesBetween(at("09:00:00"), new Date("2026-12-20T09:00:00Z"))).toBe(1440)
  })
  it("writes and reads hours and minutes", () => {
    expect([duration(580), duration(44), duration(0)]).toEqual(["9:40", "0:44", "0:00"])
    expect([clockMinutes("09:44"), clockMinutes("24:00"), clockMinutes("9:44"), clockMinutes("")]).toEqual([584, null, null, null])
  })
  it("turns a wall clock into a moment and back, also when the clock changes", () => {
    expect(momentAt(new Date("2026-12-15"), 584, "Asia/Kolkata").toISOString()).toBe("2026-12-15T04:14:00.000Z")
    for (const [d, zone] of [["2026-12-15", "America/New_York"], ["2026-03-29", "Europe/London"], ["2026-10-25", "Europe/London"], ["2026-12-15", "Pacific/Auckland"]])
      for (const m of [0, 584, 1439]) expect(clockMinutes(clockOf(momentAt(new Date(d), m, zone), zone))).toBe(m)
  })
  it("finds work at the same time, but not work that only touches", () => {
    const a = { startedAt: at("09:44:00"), minutes: 234 } // to 13:38
    const now = at("16:00:00")
    expect(overlaps(a, { startedAt: at("13:38:00"), minutes: 44 }, now)).toBe(false)
    expect(overlaps(a, { startedAt: at("13:37:00"), minutes: 44 }, now)).toBe(true)
    expect(overlaps(a, { startedAt: at("10:00:00"), minutes: 5 }, now)).toBe(true)
    expect(overlaps(a, { startedAt: null, minutes: 600 }, now)).toBe(false)
  })
  it("counts a running timer from its start until now", () => {
    const timer = { startedAt: at("10:00:20"), minutes: null }
    expect(overlaps({ startedAt: at("09:00:00"), minutes: 480 }, timer, at("11:00:00"))).toBe(true)
    expect(overlaps({ startedAt: at("09:00:00"), minutes: 60 }, timer, at("11:00:00"))).toBe(false) // until 10:00
    expect(overlaps({ startedAt: at("11:00:00"), minutes: 60 }, timer, at("11:00:40"))).toBe(false) // from now on
  })
  it("stops a timer at midnight and at the next entry", () => {
    const midnight = new Date("2026-12-16T00:00:00Z")
    expect(stoppedTimer(at("23:30:00"), new Date("2026-12-16T01:30:00Z"), midnight, [])).toEqual({ minutes: 30, cut: "midnight" })
    expect(stoppedTimer(at("10:00:00"), at("11:00:00"), midnight, [])).toEqual({ minutes: 60, cut: null })
    const next = { startedAt: at("10:45:00"), minutes: 60 }
    expect(stoppedTimer(at("10:00:30"), at("11:00:00"), midnight, [next])).toEqual({ minutes: 45, cut: "entry" })
    expect(stoppedTimer(at("10:00:30"), at("10:45:50"), midnight, [next])).toEqual({ minutes: 45, cut: null })
  })
})
