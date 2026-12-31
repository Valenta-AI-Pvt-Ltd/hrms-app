import { describe, expect, it } from "vitest"
import { balanceOf, dueIn, openPart, owedNow, replan, schedule, type Saved } from "./loans"
import { D, sum, text, ZERO } from "./money"

const saved = (list: ReturnType<typeof schedule>, paid: string[] = []): Saved[] => list.map((i, n) => ({ ...i, recovered: D(paid[n] ?? 0) }))
const all = (list: { principal: ReturnType<typeof D> }[]) => text(sum(list.map((i) => i.principal)))
const due = (i: { principal: ReturnType<typeof D>; interest: ReturnType<typeof D> }) => text(i.principal.plus(i.interest))

describe("schedule", () => {
  it("splits a loan without interest, and the last instalment is exact", () => {
    const s = schedule(D(100000), ZERO, 3, "2027-11")
    expect(s.map((i) => [i.month, text(i.principal), text(i.interest)])).toEqual([["2027-11", "33333.00", "0.00"], ["2027-12", "33333.00", "0.00"], ["2028-01", "33334.00", "0.00"]])
  })

  it("takes interest on the balance that is left", () => {
    // 1,20,000 at 12% for 12 months: the usual formula gives 10,661.85
    const s = schedule(D(120000), D("0.12"), 12, "2027-04")
    expect(due(s[0])).toBe("10662.00")
    expect([text(s[0].interest), text(s[0].principal)]).toEqual(["1200.00", "9462.00"])
    expect(text(s[1].interest)).toBe("1105.38") // 1% of 1,10,538
    expect(all(s)).toBe("120000.00")
  })

  it("always gives back the exact loan, with no negative instalment", () => {
    for (const p of ["1", "99.99", "100", "5000", "123456.78", "2500000"]) for (const r of ["0", "0.005", "0.09", "0.3"]) for (const n of [1, 2, 7, 36, 60]) {
      const s = schedule(D(p), D(r), n, "2027-04")
      expect(s).toHaveLength(n)
      expect(all(s)).toBe(text(D(p)))
      expect(s.every((i) => i.principal.gte(0) && i.interest.gte(0))).toBe(true)
    }
  })

  it("refuses what is not a loan", () => {
    for (const bad of [[0, 0, 3], [100, 0, 0], [100, 0, 61], [100, -1, 3]]) expect(() => schedule(D(bad[0]), D(bad[1]), bad[2], "2027-04")).toThrow()
  })
})

describe("a salary that was too low", () => {
  it("takes the rest first in the next month", () => {
    const s = saved(schedule(D(15000), ZERO, 3, "2027-04"), ["4000"])
    expect(dueIn(s, "2027-05").map((i) => [i.month, text(openPart(i))])).toEqual([["2027-04", "1000.00"], ["2027-05", "5000.00"]])
    expect(text(balanceOf(s))).toBe("11000.00")
  })
  it("covers the interest before the loan", () => {
    const s = saved(schedule(D(120000), D("0.12"), 12, "2027-04"), ["1000"])
    expect(text(balanceOf(s))).toBe("120000.00")
    expect(text(owedNow(s, "2027-05"))).toBe("120200.00") // 200 of the interest is open
  })
})

describe("replan", () => {
  const paid = () => saved(schedule(D(60000), ZERO, 6, "2027-04"), ["10000", "4000"]) // 46,000 left
  const check = (r: ReturnType<typeof replan>) => balanceOf([...r.past, ...r.next.map((i) => ({ ...i, recovered: ZERO }))])

  it("spreads everything that is left, also the open rest", () => {
    const r = replan(paid(), { rateYear: ZERO, count: 4, start: "2027-08" })
    expect(r.past.map((i) => [i.month, text(i.principal), text(i.recovered)])).toEqual([["2027-04", "10000.00", "10000.00"], ["2027-05", "4000.00", "4000.00"], ["2027-06", "0.00", "0.00"], ["2027-07", "0.00", "0.00"]])
    expect(r.next.map((i) => text(i.principal))).toEqual(["11500.00", "11500.00", "11500.00", "11500.00"])
    expect(text(check(r))).toBe("46000.00")
  })
  it("takes off what was repaid", () => {
    const r = replan(paid(), { rateYear: ZERO, count: 2, start: "2027-06" }, D(6000))
    expect(text(r.left)).toBe("40000.00")
    expect(text(check(r))).toBe("40000.00")
  })
  it("ends the loan when everything is repaid, and never takes more", () => {
    expect(replan(paid(), { rateYear: ZERO, count: 2, start: "2027-06" }, D(46000)).next).toEqual([])
    expect(() => replan(paid(), { rateYear: ZERO, count: 2, start: "2027-06" }, D(46001))).toThrow()
  })
  it("does not lose open interest", () => {
    const s = saved(schedule(D(120000), D("0.12"), 12, "2027-04"), ["1000"])
    const r = replan(s, { rateYear: ZERO, count: 2, start: "2027-05" })
    expect(r.next.map((i) => [text(i.principal), text(i.interest)])).toEqual([["60000.00", "200.00"], ["60000.00", "0.00"]])
    const part = replan(s, { rateYear: ZERO, count: 2, start: "2027-05" }, D(150))
    expect([text(part.left), text(part.next[0].interest)]).toEqual(["120000.00", "50.00"])
  })
  it("gives the same balance back when a finished month is opened again", () => {
    const r = replan(paid(), { rateYear: ZERO, count: 4, start: "2027-08" })
    const opened = [...r.past.map((i) => (i.month === "2027-05" ? { ...i, recovered: ZERO } : i)), ...r.next.map((i) => ({ ...i, recovered: ZERO }))]
    expect(text(balanceOf(opened))).toBe("50000.00")
  })
})
