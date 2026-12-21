import { describe, expect, it } from "vitest"
import { attendanceDay } from "@/lib/attendance"
import { contextFor, type DayOff } from "@/lib/calendar"
import { leaveKind } from "@/lib/leave-fields"
import { leaveOnDay, lopFor, lopOfDay, lopShare, lopTotals, readMonth, shiftMonth, fromBalance } from "@/lib/loss-of-pay"

const ctx = contextFor({ weekendDays: [0, 6], holidays: [{ date: "2026-06-09", name: "Founders Day", isOptional: false, locationId: null } as never] }, null)
const d = (iso: string) => new Date(`${iso}T00:00:00Z`)
const leave = (from: string, to: string, lopDays: number, more: object = {}) => ({ fromDate: d(from), toDate: d(to), lopDays, leaveType: { name: "Annual Leave", isPaid: true }, ...more })
const today = d("2026-06-30")

describe("Loss of pay", () => {
  it("takes the days beyond the balance from the end of the leave, on working days only", () => {
    // Thu 4 Jun to Wed 10 Jun: Thu, Fri, Mon, (Tue holiday), Wed
    expect([...lopShare(ctx, leave("2026-06-04", "2026-06-10", 1.5))]).toEqual([["2026-06-10", 1], ["2026-06-08", 0.5]])
    expect([...lopShare(ctx, leave("2026-06-04", "2026-06-05", 0))]).toEqual([])
    // A last day taken until its first half is half a day
    expect([...lopShare(ctx, leave("2026-06-04", "2026-06-05", 1, { toHalf: "first" }))]).toEqual([["2026-06-05", 0.5], ["2026-06-04", 0.5]])
  })

  it("splits a day that is half paid and half loss of pay", () => {
    const l = leave("2026-06-04", "2026-06-08", 1.5)
    expect(leaveOnDay(ctx, l, d("2026-06-04"))).toEqual([{ name: "Annual Leave", isPaid: true, half: false }])
    expect(leaveOnDay(ctx, l, d("2026-06-05"))).toEqual([{ name: "Annual Leave", isPaid: true, half: true }, { name: "Annual Leave (loss of pay)", isPaid: false, lop: true, half: true }])
    expect(leaveOnDay(ctx, l, d("2026-06-08"))).toEqual([{ name: "Annual Leave (loss of pay)", isPaid: false, lop: true, half: false }])
    // Unpaid leave is unpaid already, not "beyond the balance"
    expect(leaveOnDay(ctx, { ...l, leaveType: { name: "Loss of Pay", isPaid: false } }, d("2026-06-08"))).toEqual([{ name: "Loss of Pay", isPaid: false, half: false }])
  })

  it("books only the days the balance cannot pay for, and only when the type allows it", () => {
    const allows = { isPaid: true, lopWhenShort: true }
    expect(lopFor(allows, 5, 3)).toBe(2)
    expect(lopFor(allows, 5, 8)).toBe(0)
    expect(lopFor(allows, 2.5, -1)).toBe(2.5)
    expect(lopFor({ isPaid: true, lopWhenShort: false }, 5, 3)).toBe(0)
    // Unpaid leave takes nothing from a balance, so lopFor stays 0: it is read from the type instead
    expect(lopFor({ isPaid: false, lopWhenShort: true }, 5, 0)).toBe(0)
    expect(fromBalance({ days: 5, lopDays: 2 })).toBe(3)
    // A type named only "Loss of Pay" is unpaid leave
    expect(leaveKind({ name: "Loss of Pay", code: "LP", madeByApp: false })).toBe("unpaid")
  })

  it("says why a day is not paid", () => {
    const row = (iso: string, leaves: ReturnType<typeof leaveOnDay> = [], record?: object) =>
      attendanceDay({ date: d(iso), today, off: null, leaves, record: record as never })
    const passed = (iso: string) => d(iso).getTime() < today.getTime()
    const lop = (iso: string, leaves: ReturnType<typeof leaveOnDay> = [], record?: object, tracked = true, off = false) =>
      lopOfDay(row(iso, leaves, record), leaves, tracked, off, passed(iso))
    expect(lop("2026-06-03")).toEqual({ unpaidLeave: 0, overBalance: 0, absent: 1, noCheckout: 0 })
    // People who do not check in are not counted absent
    expect(lop("2026-06-03", [], undefined, false).absent).toBe(0)
    const bits = leaveOnDay(ctx, leave("2026-06-04", "2026-06-05", 0.5), d("2026-06-05"))
    expect(lop("2026-06-05", bits)).toEqual({ unpaidLeave: 0, overBalance: 0.5, absent: 0, noCheckout: 0 })
    const unpaid = [{ name: "Loss of Pay", isPaid: false, half: false }]
    expect(lop("2026-06-11", unpaid)).toEqual({ unpaidLeave: 1, overBalance: 0, absent: 0, noCheckout: 0 })
    const half = [{ name: "Annual Leave", isPaid: true, half: true }]
    expect(lop("2026-06-12", half).absent).toBe(0.5)
    expect(lop("2026-06-15", [], { checkIn: d("2026-06-15"), checkOut: null }).noCheckout).toBe(1)
    const weekend = attendanceDay({ date: d("2026-06-06"), today, off: { kind: "weekend" } })
    expect(lopOfDay(weekend, [], true, true, true)).toEqual({ unpaidLeave: 0, overBalance: 0, absent: 0, noCheckout: 0 })
    // Days to come: only approved leave counts
    const later = attendanceDay({ date: d("2026-07-06"), today, off: null })
    expect(lopOfDay(later, [], true, false, false).absent).toBe(0)
  })

  it("does not charge future, double-counted or day-off absences (review fixes)", () => {
    const row = (iso: string, leaves: ReturnType<typeof leaveOnDay> = [], record?: object, off: DayOff = null) =>
      attendanceDay({ date: d(iso), today, off, leaves, record: record as never })
    const half = [{ name: "Annual Leave", isPaid: true, half: true }]
    // (2) A half day of paid leave in the future is not half a day of absence
    expect(lopOfDay(row("2026-07-15", half), half, true, false, false).absent).toBe(0)
    // (3) A full-day unpaid leave with a stray check-in and no check-out is one day, not two
    const unpaid = [{ name: "Loss of Pay", isPaid: false, half: false }]
    const strayIn = { checkIn: d("2026-06-11"), checkOut: null }
    expect(lopOfDay(row("2026-06-11", unpaid, strayIn), unpaid, true, false, true)).toEqual({ unpaidLeave: 1, overBalance: 0, absent: 0, noCheckout: 0 })
    // (3) A full paid-leave day with a stray check-in costs nothing
    const paidFull = [{ name: "Annual Leave", isPaid: true, half: false }]
    expect(lopOfDay(row("2026-06-11", paidFull, strayIn), paidFull, true, false, true)).toEqual({ unpaidLeave: 0, overBalance: 0, absent: 0, noCheckout: 0 })
    // (4) A check-in with no check-out on a weekend or holiday is not loss of pay
    const sat = row("2026-06-06", [], { checkIn: d("2026-06-06"), checkOut: null }, { kind: "weekend" })
    expect(sat.state).toBe("no_checkout")
    expect(lopOfDay(sat, [], true, true, true)).toEqual({ unpaidLeave: 0, overBalance: 0, absent: 0, noCheckout: 0 })
  })

  it("adds up a month, with HR's changes, never below 0 or above the days", () => {
    const day = (lop: Partial<Record<"unpaidLeave" | "overBalance" | "absent" | "noCheckout", number>>, state = "absent") =>
      ({ row: { state } as never, lop: { unpaidLeave: 0, overBalance: 0, absent: 0, noCheckout: 0, ...lop } })
    const month = [day({ absent: 1 }), day({ overBalance: 0.5 }), day({}, "weekend"), day({}, "outside")]
    expect(lopTotals(month, 0)).toMatchObject({ days: 3, lop: 1.5, paid: 1.5, absent: 1, overBalance: 0.5 })
    expect(lopTotals(month, 1)).toMatchObject({ lop: 2.5, paid: 0.5 })
    expect(lopTotals(month, -5)).toMatchObject({ lop: 0, paid: 3 })
    expect(lopTotals(month, 9)).toMatchObject({ lop: 3, paid: 0 })
  })

  it("reads the month from the address", () => {
    expect(readMonth("2026-02", "2026-12-21")).toMatchObject({ month: "2026-02", from: d("2026-02-01"), to: d("2026-02-28") })
    expect(readMonth("2026-13", "2026-12-21").month).toBe("2026-12")
    expect(readMonth(undefined, "2026-12-21").month).toBe("2026-12")
    expect(shiftMonth("2026-12", 1)).toBe("2027-01")
    expect(shiftMonth("2026-01", -1)).toBe("2025-12")
  })
})
