// When the reporting manager is told about a day of attendance. Pure rules, no database access.
import type { AttendanceRow } from "@/lib/attendance"
import { clockLabel, type Shift } from "@/lib/shift"

export type AlertKind = "no_check_in" | "no_check_out"

// How long after the start of the shift a check-in is counted as missed, and after its end a check-out
export const CHECK_IN_GRACE_MIN = 60
export const CHECK_OUT_GRACE_MIN = 120

/**
 * The alert a day needs, or null. `row` is the day as the attendance page shows it, so weekends,
 * holidays, leave and days before joining or after leaving never alert. Today waits for the shift:
 * no check-in an hour after it starts, no check-out two hours after it ends. An earlier day alerts
 * when it ended that way, in case the check did not run that evening.
 * Half a day of leave never alerts: the other half may still be worked.
 */
export function alertFor(row: AttendanceRow, isToday: boolean, nowMin: number, shift: Shift): AlertKind | null {
  if (row.half) return null
  if (isToday) {
    if (row.state === "today" && nowMin >= shift.start + CHECK_IN_GRACE_MIN) return "no_check_in"
    if (row.state === "in_progress" && nowMin >= shift.end + CHECK_OUT_GRACE_MIN) return "no_check_out"
    return null
  }
  if (row.state === "absent") return "no_check_in"
  if (row.state === "no_checkout") return "no_check_out"
  return null
}

/** One line for the manager, for example "did not check in (shift starts 9:30 AM)". */
export function alertText(kind: AlertKind, shift: Shift, checkIn: string | null): string {
  if (kind === "no_check_in") return `did not check in (shift starts ${clockLabel(shift.start)})`
  return `${checkIn ? `checked in at ${checkIn} but ` : ""}did not check out (shift ends ${clockLabel(shift.end)})`
}
