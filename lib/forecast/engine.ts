import type { Accuracy, Tried } from "@/lib/forecast/types"

/*
 * Forecasts one series of numbers. Several simple methods are tested on the series' own past, and the best is
 * used only when it beats just repeating the last value. Pure arithmetic: no database, no dates.
 * Why not more methods: see docs/hrms-analytics-context/forecasting-dashboard-specification.md.
 */

type Fit = (y: number[], h: number) => number[]
type Method = { name: string; needs: number; baseline?: boolean; season?: boolean; steady?: boolean; fit: Fit } // steady: returns to a level

const mean = (a: number[]) => a.reduce((n, x) => n + x, 0) / a.length
const times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i))
const GRID = [0.1, 0.3, 0.5, 0.7, 0.9]

/** The parameters with the smallest one-step error. */
function best<P>(options: P[], error: (p: P) => number): P {
  let win = options[0], low = Infinity
  for (const p of options) { const e = error(p); if (e < low) { low = e; win = p } }
  return win
}

function smooth(y: number[], a: number) {
  let level = y[0], sse = 0
  for (const v of y.slice(1)) { sse += (v - level) ** 2; level += a * (v - level) }
  return { level, sse }
}
function damped(y: number[], [a, b, phi]: number[]) {
  let level = y[0], trend = y[1] - y[0], sse = 0
  for (const v of y.slice(1)) {
    const guess = level + phi * trend
    sse += (v - guess) ** 2
    const next = guess + a * (v - guess)
    trend = b * (next - level) + (1 - b) * phi * trend
    level = next
  }
  return { level, trend, sse }
}
function winters(y: number[], m: number, [a, g]: number[]) {
  let level = mean(y.slice(0, m)), sse = 0
  const s = times(m, (i) => y[i] - level)
  for (let t = m; t < y.length; t++) {
    const guess = level + s[t % m]
    sse += (y[t] - guess) ** 2
    const next = level + a * (y[t] - guess)
    s[t % m] += g * (y[t] - next - s[t % m])
    level = next
  }
  return { level, s, sse }
}
function line(y: number[]) {
  const n = y.length, mx = (n - 1) / 2, my = mean(y)
  let up = 0, down = 0
  y.forEach((v, i) => { up += (i - mx) * (v - my); down += (i - mx) ** 2 })
  const slope = down ? up / down : 0
  return { slope, start: my - slope * mx }
}

const DAMPED = GRID.flatMap((a) => [0.1, 0.3].flatMap((b) => [0.8, 0.9].map((phi) => [a, b, phi])))
const WINTERS = GRID.flatMap((a) => [0.1, 0.3, 0.5].map((g) => [a, g]))

function methods(m: number | null): Method[] {
  const list: Method[] = [
    { name: "Same as the last value", needs: 1, baseline: true, fit: (y, h) => times(h, () => y.at(-1)!) },
    { name: "Average of the last values", needs: 4, steady: true, fit: (y, h) => { const v = mean(y.slice(-6)); return times(h, () => v) } },
    { name: "Average change so far", needs: 4, fit: (y, h) => { const step = (y.at(-1)! - y[0]) / (y.length - 1); return times(h, (i) => y.at(-1)! + step * (i + 1)) } },
    { name: "Smoothing", needs: 6, steady: true, fit: (y, h) => { const { level } = smooth(y, best(GRID, (a) => smooth(y, a).sse)); return times(h, () => level) } },
    { name: "Smoothing with a trend that flattens", needs: 8, fit: (y, h) => { const p = best(DAMPED, (o) => damped(y, o).sse); const { level, trend } = damped(y, p); let sum = 0; return times(h, (i) => level + (sum += p[2] ** (i + 1)) * trend) } },
    { name: "Straight trend", needs: 8, fit: (y, h) => { const { slope, start } = line(y); return times(h, (i) => start + slope * (y.length + i)) } },
  ]
  if (m) list.push(
    { name: "Same as one cycle ago", needs: m, baseline: true, season: true, steady: true, fit: (y, h) => times(h, (i) => y[y.length - m + (i % m)]) },
    { name: "Smoothing with a repeating pattern", needs: 2 * m, season: true, steady: true, fit: (y, h) => { const { level, s } = winters(y, m, best(WINTERS, (o) => winters(y, m, o).sse)); return times(h, (i) => level + s[(y.length + i) % m]) } },
    { name: "Straight trend with a repeating pattern", needs: 2 * m + 2, season: true, fit: (y, h) => {
      const { slope, start } = line(y)
      const s = times(m, (k) => mean(y.map((v, i) => [v - start - slope * i, i]).filter(([, i]) => i % m === k).map(([v]) => v)))
      return times(h, (i) => start + slope * (y.length + i) + s[(y.length + i) % m])
    } },
  )
  return list
}

export type Limits = { min?: number; max?: number }
export type Result = { ahead: { value: number; low80: number; high80: number; low95: number; high95: number }[]; tried: Tried[]; rounds: number; season: number | null }

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)]
export const MIN_ROUNDS = 6

/** Null when the series is too short to test a method on at least six earlier moments. `season`: steps in one cycle, used only when two full cycles exist. */
export function forecast(y: number[], horizon: number, o: { season?: number } & Limits = {}): Result | null {
  const m = o.season && y.length >= o.season * 2 + MIN_ROUNDS ? o.season : null
  const start = Math.max(4, Math.ceil(y.length / 2), m ? m * 2 : 0)
  // The last moments, at most 12: enough to compare, and quick
  const cuts = times(y.length - start, (i) => start + i).slice(-12)
  if (cuts.length < MIN_ROUNDS || y.some((v) => !Number.isFinite(v))) return null
  const clip = (v: number) => Math.min(o.max ?? Infinity, Math.max(o.min ?? -Infinity, v))

  const tested = methods(m).filter((x) => cuts[0] >= x.needs).map((x) => {
    const errors: { e: number; step: number; actual: number }[] = []
    for (const cut of cuts) x.fit(y.slice(0, cut), Math.min(horizon, y.length - cut)).forEach((v, i) => errors.push({ e: y[cut + i] - clip(v), step: i + 1, actual: y[cut + i] }))
    const abs = errors.map((r) => Math.abs(r.e)), whole = errors.reduce((n, r) => n + Math.abs(r.actual), 0)
    return {
      x, errors, mae: mean(abs), rmse: Math.sqrt(mean(abs.map((v) => v * v))),
      wape: whole ? (abs.reduce((n, v) => n + v, 0) / whole) * 100 : null,
      mape: errors.some((r) => r.actual === 0) ? null : mean(errors.map((r) => Math.abs(r.e / r.actual))) * 100, // a zero makes it meaningless
    }
  }).sort((a, b) => a.mae - b.mae)
  const base = tested.find((t) => t.x.baseline)!
  // A clever method must be at least 5% better than the simple one
  const win = tested[0].mae < base.mae * 0.95 ? tested[0] : base

  // The range comes from the errors made in the tests. It widens as fast as those errors grew, and always a little.
  const at = (from: number, to: number) => { const a = win.errors.filter((r) => r.step >= from && r.step <= to).map((r) => Math.abs(r.e)); return a.length >= 4 ? mean(a) : null }
  const last = Math.max(...win.errors.map((r) => r.step))
  const [near, far] = [at(1, 1), at(Math.max(2, Math.ceil(last / 2)), last)]
  const measured = near && far ? Math.log(far / near) / Math.log(Math.max(2, last * 0.75)) : 0.5
  // Few tests say little about how fast errors grow. A series that wanders grows at least like a square root; one that returns to its level hardly
  const grow = Math.min(1, Math.max(win.x.steady ? 0.15 : 0.5, measured))
  const scaled = win.errors.map((r) => Math.abs(r.e) / r.step ** grow).sort((a, b) => a - b)
  const spread = Math.sqrt(mean(scaled.map((v) => v * v)))
  // The method was chosen because it did well in these same tests, so its errors look smaller than they are
  const fair = 1 + (win.x.steady ? 0.6 : 1.6) / Math.sqrt(cuts.length)
  const [w80, w95] = [Math.max(quantile(scaled, 0.8), spread * 1.28) * fair, Math.max(quantile(scaled, 0.95), spread * 1.96) * fair]

  return {
    rounds: cuts.length, season: win.x.season ? m : null,
    ahead: win.x.fit(y, horizon).map((v, i) => { const g = (i + 1) ** grow; return { value: clip(v), low80: clip(v - w80 * g), high80: clip(v + w80 * g), low95: clip(v - w95 * g), high95: clip(v + w95 * g) } }),
    tried: [win, ...tested.filter((t) => t !== win)].map((t) => ({ method: t.x.name, mae: t.mae, rmse: t.rmse, wape: t.wape, mape: t.mape, used: t === win, baseline: !!t.x.baseline })),
  }
}

/** In words. Counts of people leaving are too small for a percentage, so they are judged by the error itself. */
export function accuracyOf(t: Tried, metric: string): Accuracy {
  if (metric === "attrition") return t.mae <= 1 && !t.baseline ? "good" : t.mae <= 2 ? "fair" : "low"
  if (t.wape === null || t.wape > 25) return "low"
  return t.wape < 10 && !t.baseline ? "good" : "fair"
}

/** Whether recent forecasts were clearly worse than their tests promised. */
export function gotWorse(compared: { actual: number; low95: number; high95: number; value: number }[], mae: number): boolean {
  const recent = compared.slice(-2)
  if (recent.length < 2) return false
  return recent.every((c) => c.actual < c.low95 || c.actual > c.high95) || mean(compared.slice(-3).map((c) => Math.abs(c.actual - c.value))) >= Math.max(1, mae) * 1.5
}
