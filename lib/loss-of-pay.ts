// Loss of pay (LOP): which days of leave are unpaid, and a month's figures for payroll.
// Pure rules, no database access.
import { isWorkingDay, type DayContext } from "@/lib/calendar"
import type { AttendanceRow } from "@/lib/attendance"
import { isoDay } from "@/lib/dates"
import { partOn, type Span } from "@/lib/leave-fields"

export const MAX_ADJUST = 31 // days in one adjustment, up or down
export const MAX_ADJUST_REASON = 200
export const LOP_SUFFIX = " (loss of pay)"

/**
 * The days of paid leave that the balance did not cover, and how much of each is unpaid.
 * They are the last working days of the leave: the balance pays for the first days.
 */
export function lopShare(ctx: DayContext, l: Span & { lopDays: number }): Map<string, number> {
  const out = new Map<string, number>()
  let left = l.lopDays
  for (let t = l.toDate.getTime(); left > 0 && t >= l.fromDate.getTime(); t -= 86_400_000) {
    const d = new Date(t)
    if (!isWorkingDay(ctx, d)) continue
    const size = partOn(l, d) === "full" ? 1 : 0.5
    const take = Math.min(size, left)
    out.set(isoDay(d), take)
    left -= take
  }
  return out
}

export type LeaveBit = { name: string; isPaid: boolean; half: boolean; lop?: boolean }

/**
 * One approved leave on one day, as the attendance rules read it. Paid leave beyond the balance
 * becomes unpaid, named "… (loss of pay)". A whole day of which half is beyond the balance
 * becomes two halves: one paid, one unpaid.
 */
export function leaveOnDay(
  ctx: DayContext,
  l: Span & { lopDays?: number; leaveType: { name: string; isPaid: boolean } },
  date: Date,
  share?: Map<string, number>,
): LeaveBit[] {
  const half = partOn(l, date) !== "full"
  const { name, isPaid } = l.leaveType
  const unpaid = isPaid && l.lopDays ? (share ?? lopShare(ctx, { ...l, lopDays: l.lopDays })).get(isoDay(date)) ?? 0 : 0
  if (!unpaid) return [{ name, isPaid, half }]
  const lop = { name: name + LOP_SUFFIX, isPaid: false, lop: true }
  if (half || unpaid >= 1) return [{ ...lop, half }]
  return [{ name, isPaid: true, half: true }, { ...lop, half: true }]
}

/**
 * How many of the asked days the balance cannot pay for. Only paid types that allow it have any.
 * Unpaid leave is every day loss of pay, but it is read from the type being unpaid, not from this
 * number, and it takes nothing from a balance, so it stays 0 here.
 */
export function lopFor(t: { isPaid: boolean; lopWhenShort: boolean }, days: number, left: number): number {
  if (!t.isPaid || !t.lopWhenShort || days <= left) return 0
  return Math.min(days, days - Math.max(0, left))
}

/** The days a request takes from the balance: the loss of pay part is not taken from it. */
export const fromBalance = (r: { days: number; lopDays?: number | null }) => Math.max(0, r.days - (r.lopDays ?? 0))

export type LopDay = { unpaidLeave: number; overBalance: number; absent: number; noCheckout: number }

/**
 * Why a day is not paid. A working day is paid or not paid as a whole, in halves. Days to come
 * count only for leave that is already approved; absence counts only for days that have passed.
 * `tracked` is false for people who do not check in at all: their absence is not loss of pay.
 */
export function lopOfDay(row: AttendanceRow, bits: LeaveBit[], tracked: boolean, off: boolean, passed: boolean): LopDay {
  const out: LopDay = { unpaidLeave: 0, overBalance: 0, absent: 0, noCheckout: 0 }
  // A day off is never loss of pay, even if someone checked in on it: a stray check-in makes the day
  // read as "no check-out", so the state alone cannot tell a day off from a working day.
  if (off || row.state === "outside") return out
  const full = bits.find((b) => !b.half)
  for (const b of full ? [full] : bits.slice(0, 2)) {
    if (b.isPaid) continue
    const size = b.half ? 0.5 : 1
    if (b.lop) out.overBalance += size
    else out.unpaidLeave += size
  }
  if (!tracked) return out
  // A full day of leave already accounts for the whole day, so a missing check-out or the "other
  // half" of the day is not charged on top of it. Absence counts only for days that have passed.
  if (!full) {
    const leave = Math.min(1, bits.slice(0, 2).length * 0.5)
    if (row.state === "absent") out.absent = 1
    else if (row.state === "half_leave" && passed) out.absent = Math.max(0, 1 - leave)
    else if (row.state === "no_checkout") out.noCheckout = row.half ? 0.5 : 1
  }
  return out
}

export type LopLine = LopDay & {
  employeeId: string
  name: string
  code: string | null
  department: string | null
  manager: string | null
  days: number // calendar days of the month the person worked here
  adjusted: number
  lop: number
  paid: number
  tracked: boolean
}

/** Adds up a month for one person. */
export function lopTotals(days: { row: AttendanceRow; lop: LopDay }[], adjusted: number) {
  const sum = (k: keyof LopDay) => days.reduce((a, d) => a + d.lop[k], 0)
  const parts = { unpaidLeave: sum("unpaidLeave"), overBalance: sum("overBalance"), absent: sum("absent"), noCheckout: sum("noCheckout") }
  const employed = days.filter((d) => d.row.state !== "outside").length
  const lop = Math.min(employed, Math.max(0, parts.unpaidLeave + parts.overBalance + parts.absent + parts.noCheckout + adjusted))
  return { ...parts, days: employed, adjusted, lop, paid: employed - lop }
}

/** "2 days", "1 day", "0.5 day". */
export const dayCount = (n: number) => `${n} ${n === 1 || n === 0.5 ? "day" : "days"}`

export const LOP_HEAD = ["Employee ID", "Employee", "Department", "Reporting manager", "Days in month", "Unpaid leave", "Leave beyond balance", "Absent", "No check-out", "HR adjustment", "Loss of pay days", "Paid days"]

export function lopCsvRow(l: LopLine): (string | number)[] {
  return [l.code ?? "", l.name, l.department ?? "", l.manager ?? "", l.days, l.unpaidLeave, l.overBalance, l.absent, l.noCheckout, l.adjusted, l.lop, l.paid]
}

/** The month asked for in the address ("2026-12"), or this month. */
export function readMonth(asked: string | undefined, todayIso: string): { month: string; from: Date; to: Date } {
  const ok = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : todayIso.slice(0, 7)
  const [y, m] = ok.split("-").map(Number)
  return { month: ok, from: new Date(Date.UTC(y, m - 1, 1)), to: new Date(Date.UTC(y, m, 0)) }
}

export function shiftMonth(month: string, step: number): string {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(Date.UTC(y, m - 1 + step, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}
