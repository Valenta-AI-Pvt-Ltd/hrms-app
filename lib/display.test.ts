import { describe, expect, it } from "vitest"
import { DATE_FORMATS, FULL_DATE, makeDisplay, SHORT_DATE, type DateFormat } from "@/lib/display"

const of = (dateFormat: DateFormat, timeZone = "Asia/Kolkata") => makeDisplay({ dateFormat, timeZone, companyTimeZone: "Asia/Kolkata" })

describe("display", () => {
  it("writes a full date in every format", () => {
    expect(DATE_FORMATS.map((f) => of(f).day("2026-06-05"))).toEqual(["5 Jun 2026", "Jun 5, 2026", "05/06/2026", "06/05/2026", "2026-06-05"])
  })
  it("keeps a date without a year in words", () => {
    expect(DATE_FORMATS.map((f) => of(f).day("2026-06-05", SHORT_DATE))).toEqual(["5 Jun", "Jun 5", "5 Jun", "Jun 5", "5 Jun"])
    expect(of("dd/MM/yyyy").day("2026-06-05", { month: "long", year: "numeric" })).toBe("June 2026")
  })
  it("writes a range in one style", () => {
    expect(of("d MMM yyyy").range("2026-12-14", "2026-12-20")).toBe("14 Dec – 20 Dec 2026")
    expect(of("MM/dd/yyyy").range("2026-12-14", "2026-12-20")).toBe("12/14/2026 – 12/20/2026")
    expect(of("d MMM yyyy").range("2026-12-14", "2026-12-14")).toBe("14 Dec 2026")
  })
  it("puts the weekday first", () => {
    expect(of("yyyy-MM-dd").day("2026-06-05", { ...FULL_DATE, weekday: "short" })).toBe("Fri, 2026-06-05")
  })
  it("never moves a calendar day, but shows moments in the person's time zone", () => {
    for (const tz of ["America/Los_Angeles", "Pacific/Auckland"]) expect(of("yyyy-MM-dd", tz).day("2026-06-05")).toBe("2026-06-05")
    const late = "2026-06-05T20:00:00Z"
    expect(of("yyyy-MM-dd").on(late)).toBe("2026-06-06")
    expect(of("yyyy-MM-dd", "America/New_York").on(late)).toBe("2026-06-05")
    expect(of("d MMM yyyy").at(late)).toMatch(/^6 Jun, 1:30\sAM$/)
    expect(of("MMM d, yyyy", "America/New_York").at(late)).toMatch(/^Jun 5, 4:00\sPM$/)
  })
})
