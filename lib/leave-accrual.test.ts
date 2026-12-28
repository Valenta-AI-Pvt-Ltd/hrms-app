import { describe, expect, it } from "vitest"
import { accrualSummary, allocatedSoFar, crossesHalf, perPart } from "./leave-accrual"

const d = (iso: string) => new Date(`${iso}T00:00:00Z`)
const annual = { accrual: "HALF_YEARLY" as const, daysAllowed: 18, lapseEachPeriod: true }
const annualKeep = { ...annual, lapseEachPeriod: false }
const sick = { accrual: "MONTHLY" as const, daysAllowed: 12, lapseEachPeriod: false }
const yearly = { accrual: "YEARLY" as const, daysAllowed: 18, lapseEachPeriod: false }
const at = (today: string, extra: { joined?: string; takenFirstHalf?: number; year?: number; notOwn?: number } = {}) => ({
  year: extra.year ?? 2026, today: d(today), joined: extra.joined ? d(extra.joined) : null, takenFirstHalf: extra.takenFirstHalf ?? 0, notOwn: extra.notOwn ?? 0,
})

describe("perPart and accrualSummary", () => {
  it("splits the yearly allowance into its parts", () => {
    expect(perPart(annual)).toBe(9)
    expect(perPart(sick)).toBe(1)
    expect(perPart(yearly)).toBe(18)
  })
  it("describes the rule in words", () => {
    expect(accrualSummary(annual)).toBe("9 days every 6 months, unused days end on 30 June")
    expect(accrualSummary(sick)).toBe("1 day every month")
    expect(accrualSummary(yearly)).toBe("18 days a year")
  })
})

describe("allocatedSoFar: once a year", () => {
  it("gives the whole allowance at any time", () => {
    expect(allocatedSoFar(yearly, at("2026-01-01"))).toBe(18)
    expect(allocatedSoFar(yearly, at("2026-01-01", { year: 2027 }))).toBe(18)
  })
})

describe("allocatedSoFar: sick leave every month", () => {
  it("adds one day on the 1st of each month: 1 in January, 2 in February, 12 in December", () => {
    expect(allocatedSoFar(sick, at("2026-01-01"))).toBe(1)
    expect(allocatedSoFar(sick, at("2026-01-31"))).toBe(1)
    expect(allocatedSoFar(sick, at("2026-02-01"))).toBe(2)
    expect(allocatedSoFar(sick, at("2026-12-15"))).toBe(12)
  })
  it("starts again at 1 in the next January (a new year's balance)", () => {
    expect(allocatedSoFar(sick, at("2027-01-05", { year: 2027 }))).toBe(1)
  })
  it("gives the whole year for a past year, and the first month of a year to come", () => {
    expect(allocatedSoFar(sick, at("2027-03-01", { year: 2026 }))).toBe(12)
    expect(allocatedSoFar(sick, at("2026-12-20", { year: 2027 }))).toBe(1)
  })
  it("does not lose days to rounding", () => {
    const ten = { ...sick, daysAllowed: 10 }
    expect(allocatedSoFar(ten, at("2026-12-01"))).toBe(10)
    expect(allocatedSoFar(ten, at("2026-06-01"))).toBe(5)
  })
  it("gives a joiner the month they join in full, and nothing for earlier months", () => {
    expect(allocatedSoFar(sick, at("2026-03-10", { joined: "2026-03-10" }))).toBe(1)
    expect(allocatedSoFar(sick, at("2026-05-02", { joined: "2026-03-10" }))).toBe(3)
    expect(allocatedSoFar(sick, at("2026-05-02", { joined: "2025-08-01" }))).toBe(5)
    expect(allocatedSoFar(sick, at("2026-05-02", { joined: "2026-09-01" }))).toBe(0)
  })
})

describe("allocatedSoFar: annual leave every 6 months", () => {
  it("gives 9 from 1 January and 9 more from 1 July when unused days are kept", () => {
    expect(allocatedSoFar(annualKeep, at("2026-01-01"))).toBe(9)
    expect(allocatedSoFar(annualKeep, at("2026-06-30"))).toBe(9)
    expect(allocatedSoFar(annualKeep, at("2026-07-01"))).toBe(18)
  })
  it("ends the January half's unused days on 30 June", () => {
    // 4 of the first 9 used: from 1 July the row shows 9 new + the 4 used, so 9 can still be taken
    expect(allocatedSoFar(annual, at("2026-07-01", { takenFirstHalf: 4 }))).toBe(13)
    expect(allocatedSoFar(annual, at("2026-07-01", { takenFirstHalf: 0 }))).toBe(9)
    expect(allocatedSoFar(annual, at("2026-07-01", { takenFirstHalf: 9 }))).toBe(18)
    // Days beyond the half's 9 (carried or HR's extra days) never add to it
    expect(allocatedSoFar(annual, at("2026-07-01", { takenFirstHalf: 12 }))).toBe(18)
    expect(allocatedSoFar(annual, at("2026-06-30", { takenFirstHalf: 4 }))).toBe(9)
  })
  it("gives a joiner the half they join in, in full", () => {
    expect(allocatedSoFar(annual, at("2026-03-10", { joined: "2026-03-10" }))).toBe(9)
    expect(allocatedSoFar(annual, at("2026-08-20", { joined: "2026-08-20" }))).toBe(9)
    // Joined in March, so both halves count: the first half's use decides what stays
    expect(allocatedSoFar(annual, at("2026-08-20", { joined: "2026-03-10", takenFirstHalf: 2 }))).toBe(11)
    // Joined in August: the first half was never given, so nothing of it stays
    expect(allocatedSoFar(annual, at("2026-08-20", { joined: "2026-08-20", takenFirstHalf: 2 }))).toBe(9)
  })
})

describe("crossesHalf", () => {
  it("is true only for a range from June into July of the same year", () => {
    expect(crossesHalf(d("2026-06-29"), d("2026-07-02"))).toBe(true)
    expect(crossesHalf(d("2026-06-01"), d("2026-06-30"))).toBe(false)
    expect(crossesHalf(d("2026-07-01"), d("2026-07-03"))).toBe(false)
  })
})

describe("allocatedSoFar: next year and days that are not the year's own", () => {
  it("lets the first half of next year be booked in December", () => {
    expect(allocatedSoFar(annual, at("2026-12-20", { year: 2027 }))).toBe(9)
    expect(allocatedSoFar(annual, at("2026-12-20", { year: 2027, joined: "2027-08-01" }))).toBe(0)
  })
  it("pays first-half leave from carried and extra days first", () => {
    // 5 days taken in March, all from 5 carried days: the first half's own 9 all lapse
    expect(allocatedSoFar(annual, at("2026-07-02", { takenFirstHalf: 5, notOwn: 5 }))).toBe(9)
    // 7 taken, 5 of them carried: 2 own days were used and stay counted
    expect(allocatedSoFar(annual, at("2026-07-02", { takenFirstHalf: 7, notOwn: 5 }))).toBe(11)
    // no carried days: as before
    expect(allocatedSoFar(annual, at("2026-07-02", { takenFirstHalf: 5 }))).toBe(14)
  })
})
