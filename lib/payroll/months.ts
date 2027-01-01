import { addMonths, dayIn, firstDay, lastDay } from "./dates"

// The dates of a payroll month. Nothing here reads the database.

/** PAST_CUTOFF: nobody closed it, but the last day for inputs is over */
export type MonthState = "OPEN" | "PAST_CUTOFF" | "CLOSED" | "DONE"
export const stateOf = (status: "OPEN" | "INPUTS_CLOSED" | "CLOSED", cutoff: string, today: string): MonthState =>
  status === "CLOSED" ? "DONE" : status === "INPUTS_CLOSED" ? "CLOSED" : today > cutoff ? "PAST_CUTOFF" : "OPEN"

/** The legal rules start here */
export const FIRST_MONTH = "2026-04"
export const MONTHS_AHEAD = 6

export const usualDates = (month: string, cutoffDay: number, payDay: number) => ({ cutoffDate: dayIn(month, cutoffDay), payDate: dayIn(addMonths(month, 1), payDay) })

/** The field that is wrong and why, or null. The cut-off may be in the next month, but not after the pay day. */
export function wrongDates(month: string, cutoffDate: string, payDate: string): { field: "cutoffDate" | "payDate"; message: string } | null {
  if (cutoffDate < firstDay(month)) return { field: "cutoffDate", message: "The cut-off date cannot be before the month starts" }
  if (payDate < cutoffDate) return { field: "payDate", message: "The pay day cannot be before the cut-off date" }
  if (payDate > lastDay(addMonths(month, 1))) return { field: "payDate", message: "The pay day must be before the end of the next month" }
  return null
}
