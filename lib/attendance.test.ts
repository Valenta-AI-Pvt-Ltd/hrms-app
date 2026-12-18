import { describe, expect, it } from "vitest"
import { attendanceDay, attendanceTotals, monthOf, readPeriod, stepPeriod, weekOf, type DayFacts } from "@/lib/attendance"

const d = (iso: string) => new Date(`${iso}T00:00:00Z`)
const today = d("2026-12-16") // a Wednesday
const weekend = { kind: "weekend" } as const
const worked = (out = true) => ({ checkIn: new Date("2026-12-14T03:55:00Z"), checkOut: out ? new Date("2026-12-14T14:00:00Z") : null, hoursWorked: out ? 10.08 : null, status: "wfh", checkOutNote: null })
const at = (iso: string, more: Partial<DayFacts> = {}) => attendanceDay({ date: d(iso), today, off: null, ...more })
const short = (iso: string, more: Partial<DayFacts> = {}) => {
  const r = at(iso, more)
  return [r.state, r.payable]
}
const casual = { name: "Annual leave", isPaid: true, half: false }

describe("attendance days", () => {
  it("counts the week of 13 December as in the design: 4 payable, 2 present, 2 weekends", () => {
    const days = [
      at("2026-12-13", { off: weekend }), at("2026-12-14", { record: worked() }), at("2026-12-15", { record: worked() }),
      at("2026-12-16", { record: worked(false) }), at("2026-12-17"), at("2026-12-18"), at("2026-12-19", { off: weekend }),
    ]
    expect(attendanceTotals(days, "2026-12-16")).toEqual({ payable: 4, present: 2, leave: 0, holidays: 0, weekends: 2, absent: 0 })
    expect(days.map((x) => x.state)).toEqual(["weekend", "present", "present", "in_progress", "upcoming", "upcoming", "weekend"])
  })
  it("counts the week of 20 December as in the design: 6.5 payable, 3.5 leave", () => {
    const days = [
      at("2026-12-20", { off: weekend }), at("2026-12-21", { leaves: [{ ...casual, half: true }] }),
      ...["2026-12-22", "2026-12-23", "2026-12-24"].map((x) => at(x, { leaves: [casual] })),
      at("2026-12-25", { off: { kind: "holiday", name: "Christmas" } }), at("2026-12-26", { off: weekend }),
    ]
    expect(attendanceTotals(days, "2026-12-16")).toEqual({ payable: 6.5, present: 0, leave: 3.5, holidays: 1, weekends: 2, absent: 0 })
  })
  it("does not pay absence, unpaid leave or a missing check-out", () => {
    expect(short("2026-12-15")).toEqual(["absent", 0])
    expect(short("2026-12-15", { leaves: [{ ...casual, isPaid: false }] })).toEqual(["leave", 0])
    expect(short("2026-12-15", { record: worked(false) })).toEqual(["no_checkout", 0])
    expect(short("2026-12-16")).toEqual(["today", null])
  })
  it("pays both halves of a day", () => {
    const half = { ...casual, half: true }
    expect(short("2026-12-15", { leaves: [half], record: worked() })).toEqual(["present", 1])
    expect(short("2026-12-15", { leaves: [{ ...half, isPaid: false }], record: worked() })).toEqual(["present", 0.5])
    const missed = at("2026-12-15", { leaves: [half] })
    expect(attendanceTotals([missed], "2026-12-16")).toMatchObject({ payable: 0.5, leave: 0.5, absent: 0.5 })
    expect(attendanceTotals([at("2026-12-15", { leaves: [half], record: worked() })], "2026-12-16")).toMatchObject({ payable: 1, present: 0.5, leave: 0.5 })
  })
  it("adds up two half days of leave", () => {
    const morning = { ...casual, half: true }
    const afternoon = { name: "Sick leave", isPaid: true, half: true }
    const both = at("2026-12-15", { leaves: [morning, afternoon] })
    expect(both).toMatchObject({ state: "leave", detail: "Annual leave + Sick leave", half: false, payable: 1 })
    expect(attendanceTotals([both], "2026-12-16")).toMatchObject({ payable: 1, leave: 1, absent: 0 })
    expect(short("2026-12-15", { leaves: [morning, { ...afternoon, isPaid: false }] })).toEqual(["leave", 0.5])
    expect(at("2026-12-15", { leaves: [morning, morning] }).detail).toBe("Annual leave")
    expect(short("2026-12-15", { leaves: [morning, casual] })).toEqual(["leave", 1]) // never more than a day
  })
  it("counts a worked weekend once, and leave over a weekend as weekend", () => {
    expect(attendanceTotals([at("2026-12-13", { off: weekend, record: worked() })], "2026-12-16")).toMatchObject({ payable: 1, present: 1, weekends: 0 })
    expect(short("2026-12-13", { off: weekend, leaves: [{ ...casual, isPaid: false }] })).toEqual(["weekend", 1])
  })
  it("pays nothing before joining or after the last day", () => {
    expect(short("2026-12-13", { off: weekend, joined: d("2026-12-14") })).toEqual(["outside", 0])
    expect(short("2026-12-14", { joined: d("2026-12-14") })).toEqual(["absent", 0])
    expect(short("2026-12-19", { off: weekend, left: d("2026-12-18") })).toEqual(["outside", 0])
  })
})

describe("attendance periods", () => {
  it("has weeks from Sunday and whole months, and steps through them", () => {
    expect(weekOf("2026-12-16")).toEqual({ from: "2026-12-13", to: "2026-12-19" })
    expect(weekOf("2026-12-13", 1)).toEqual({ from: "2026-12-20", to: "2026-12-26" })
    expect(stepPeriod(weekOf("2026-12-16"), -1)).toEqual({ from: "2026-12-06", to: "2026-12-12" })
    expect(stepPeriod(monthOf("2026-12-16"), 1)).toEqual({ from: "2027-01-01", to: "2027-01-31" })
    expect(stepPeriod({ from: "2026-12-01", to: "2026-12-03" }, 1)).toEqual({ from: "2026-12-04", to: "2026-12-06" })
  })
  it("falls back to this week for anything wrong", () => {
    const week = weekOf("2026-12-16")
    for (const p of [{}, { from: "2026-12-10" }, { from: "2026-12-10", to: "2026-12-01" }, { from: "x", to: "y" }, { from: "2026-13-40", to: "2026-13-41" }, { from: "2026-01-01", to: "2026-12-01" }, { from: "2020-01-01", to: "2020-01-02" }])
      expect(readPeriod(p, today)).toEqual(week)
    expect(readPeriod({ from: "2026-12-01", to: "2026-12-10" }, today)).toEqual({ from: "2026-12-01", to: "2026-12-10" })
  })
})
