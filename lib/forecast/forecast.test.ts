import { describe, expect, it } from "vitest"
import { accuracyOf, forecast, gotWorse } from "./engine"
import { NO_CHANGE, scenario } from "./scenario"

const series = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i))
/** The same "random" numbers every time. */
const noise = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x) - 0.5 }

let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const bell = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random())

describe("forecast", () => {
  it("follows a steady trend and beats the simple method", () => {
    const r = forecast(series(24, (i) => 100 + 2 * i), 6)!
    expect(r.ahead.map((a) => Math.round(a.value))).toEqual([148, 150, 152, 154, 156, 158])
    expect(r.tried[0]).toMatchObject({ used: true, baseline: false })
    expect(accuracyOf(r.tried[0], "headcount")).toBe("good")
  })
  it("finds a repeating weekly pattern", () => {
    const week = [95, 94, 93, 90, 70]
    const r = forecast(series(60, (i) => week[i % 5] + noise(i)), 5, { season: 5, min: 0, max: 100 })!
    r.ahead.forEach((a, i) => expect(Math.abs(a.value - week[i])).toBeLessThan(1.5))
    expect(r.season).toBe(5)
  })
  it("keeps the simple method when nothing is clearly better", () => {
    const r = forecast(series(24, () => 50), 3)!
    expect(r.tried[0].baseline).toBe(true)
    expect(accuracyOf(r.tried[0], "headcount")).toBe("fair")
  })
  it("gives a range that holds the value, widens and stays inside the limits", () => {
    const r = forecast(series(30, (i) => 97 + 3 * noise(i)), 10, { min: 0, max: 100 })!
    for (const a of r.ahead) {
      expect(a.low95).toBeLessThanOrEqual(a.low80)
      expect(a.low80).toBeLessThanOrEqual(a.value)
      expect(a.value).toBeLessThanOrEqual(a.high80)
      expect(a.high95).toBeLessThanOrEqual(100)
    }
    expect(r.ahead[9].value - r.ahead[9].low80).toBeGreaterThan(r.ahead[0].value - r.ahead[0].low80)
  })
  // The words on the page are "in 8 of 10 cases". This measures it on made-up companies whose future is known.
  it.each([
    ["headcount that wanders", 24, 6, {}, () => { let l = 200; return () => (l += 1 + 2.5 * bell()) }],
    ["a short history", 14, 6, {}, () => { let l = 100; return () => (l += 1 + 2 * bell()) }],
    ["a few people leaving", 30, 6, {}, () => () => { let k = 0, q = random(); while (q > Math.exp(-2)) { k++; q *= random() } return k }],
    ["attendance with a weekly pattern", 80, 20, { season: 5, max: 100 }, () => (i: number) => Math.min(100, [94, 93, 93, 91, 85][i % 5] + 2 * bell())],
    ["leave per week", 40, 12, {}, () => () => Math.max(0, 20 + 5 * bell())],
  ] as [string, number, number, { season?: number; max?: number }, () => (i: number) => number][])("has honest ranges for %s", (_, n, h, o, make) => {
    let in80 = 0, in95 = 0, all = 0
    for (let r = 0; r < 200; r++) {
      const f = make(), y = series(n + h, f)
      forecast(y.slice(0, n), h, { min: 0, ...o })!.ahead.forEach((p, i) => {
        all++
        if (y[n + i] >= p.low80 && y[n + i] <= p.high80) in80++
        if (y[n + i] >= p.low95 && y[n + i] <= p.high95) in95++
      })
    }
    expect(in80 / all).toBeGreaterThan(0.75)
    expect(in80 / all).toBeLessThan(0.95)
    expect(in95 / all).toBeGreaterThan(0.9)
  })
  it("refuses a short series and one with gaps", () => {
    expect(forecast(series(9, (i) => i), 3)).toBeNull()
    expect(forecast([...series(20, (i) => i), NaN], 3)).toBeNull()
  })
  it("leaves out the average percentage error when a real value was 0, and copes with only zeros", () => {
    const r = forecast(series(24, (i) => (i % 3 ? 1 : 0)), 3, { min: 0 })!
    expect(r.tried.every((t) => t.mape === null)).toBe(true)
    expect(r.tried[0].wape).not.toBeNull()
    expect(forecast(series(24, () => 0), 3, { min: 0 })!.tried[0]).toMatchObject({ mae: 0, wape: null })
  })
  it("notices when real values keep falling outside the range", () => {
    const c = (actual: number) => ({ actual, value: 100, low95: 95, high95: 105 })
    expect(gotWorse([c(101), c(120), c(121)], 2)).toBe(true)
    expect(gotWorse([c(120), c(101)], 30)).toBe(false)
    expect(gotWorse([c(120)], 2)).toBe(false)
  })
})

describe("scenario", () => {
  const f = [100, 102, 104, 106], left = [2, 2, 2, 2]
  it("changes nothing without assumptions", () => expect(scenario(f, left, NO_CHANGE)).toEqual(f))
  it("adds people from their month on, and more people leaving month by month", () => {
    expect(scenario(f, left, { ...NO_CHANGE, hires: 20, hireMonth: 3 })).toEqual([100, 102, 124, 126])
    expect(scenario(f, left, { ...NO_CHANGE, attritionPct: 50 })).toEqual([99, 100, 101, 102])
    expect(scenario(f, left, { ...NO_CHANGE, growthPct: 10 })[3]).toBe(117)
    expect(scenario([2], [50], { ...NO_CHANGE, attritionPct: 200 })).toEqual([0])
  })
})
