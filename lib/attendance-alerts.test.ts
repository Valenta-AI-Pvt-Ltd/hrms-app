import { describe, expect, it } from "vitest"
import { alertFor, alertText } from "./attendance-alerts"
import type { AttendanceRow } from "./attendance"
import { parseShift } from "./shift"

const shift = parseShift("9:30 AM To 6:30 PM") // 570 to 1110 minutes
const row = (state: AttendanceRow["state"], half = false) => ({ state, half }) as AttendanceRow

describe("alertFor", () => {
  it("waits an hour after the shift starts before a missed check-in", () => {
    expect(alertFor(row("today"), true, 570 + 59, shift)).toBeNull()
    expect(alertFor(row("today"), true, 570 + 60, shift)).toBe("no_check_in")
  })
  it("waits two hours after the shift ends before a missed check-out", () => {
    expect(alertFor(row("in_progress"), true, 1110 + 119, shift)).toBeNull()
    expect(alertFor(row("in_progress"), true, 1110 + 120, shift)).toBe("no_check_out")
  })
  it("catches an earlier day that ended without a check-in or check-out", () => {
    expect(alertFor(row("absent"), false, 0, shift)).toBe("no_check_in")
    expect(alertFor(row("no_checkout"), false, 0, shift)).toBe("no_check_out")
  })
  it("never alerts on days off, leave, half days of leave or finished days", () => {
    for (const s of ["weekend", "holiday", "leave", "present", "outside", "upcoming"] as const) {
      expect(alertFor(row(s), true, 1439, shift)).toBeNull()
      expect(alertFor(row(s), false, 1439, shift)).toBeNull()
    }
    expect(alertFor(row("today", true), true, 1439, shift)).toBeNull()
    expect(alertFor(row("absent", true), false, 0, shift)).toBeNull()
  })
  it("says what happened", () => {
    expect(alertText("no_check_in", shift, null)).toBe("did not check in (shift starts 9:30 AM)")
    expect(alertText("no_check_out", shift, "9:42 AM")).toBe("checked in at 9:42 AM but did not check out (shift ends 6:30 PM)")
  })
})
