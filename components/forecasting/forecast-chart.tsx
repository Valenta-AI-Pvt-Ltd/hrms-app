"use client"

import { useEffect, useRef, useState } from "react"
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { ChartNoAxesColumn, Table2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { METRICS, type Ahead, type Metric, type Point } from "@/lib/forecast/types"
import { say } from "@/lib/forecast/words"

const INK = "#0a2735", BLUE = "#3a5a8c", PALE = "#dbe5f3", MID = "#b3c8e6", AMBER = "#d97706", GREY = "#99a1af", GREEN = "#0f9f8f"
const axis = { fontSize: 12, fill: "#4b5563" } as const
const plain = { tickLine: false, axisLine: false } as const
export type Extra = { name: string; color: string; points: Point[] }
type Item = { day: string; actual?: number; forecast?: number; wide?: [number, number]; likely?: [number, number]; [extra: `x${number}`]: number | undefined }

/** The past as a full line, the forecast dashed with its two ranges. Never one line, so nobody takes a guess for a fact. */
export function ForecastChart({ metric, title, sub, actual, ahead, extra = [], planned = [] }: { metric: Metric; title: string; sub: string; actual: Point[]; ahead: Ahead[]; extra?: Extra[]; planned?: (Point & { label: string })[] }) {
  const show = useDisplay()
  const [table, setTable] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  // On a phone the chart is wider than the screen: start at the forecast, not in the past
  useEffect(() => { if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth }, [table])
  const monthly = METRICS[metric].step === "month"
  const short = (day: string) => show.day(day, monthly ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" })
  const unit = metric === "attendance" ? "" : metric === "leave" ? " days" : " people"
  const text = (v: number) => `${say(metric, v)}${unit}`

  const rows = new Map<string, Item>()
  const at = (day: string) => { let r = rows.get(day); if (!r) rows.set(day, (r = { day })); return r }
  for (const p of actual) at(p.day).actual = p.value
  const last = actual.at(-1)
  const real = new Set(actual.map((p) => p.day))
  // The dashed line starts where the known one ends
  if (last && ahead.length) { const r = at(last.day); r.forecast = last.value; r.wide = [last.value, last.value]; r.likely = [last.value, last.value] }
  for (const a of ahead) Object.assign(at(a.day), { forecast: a.value, wide: [a.low95, a.high95], likely: [a.low80, a.high80] })
  extra.forEach((x, i) => { if (last && !real.has(x.points[0]?.day)) at(last.day)[`x${i}`] = last.value; for (const p of x.points) at(p.day)[`x${i}`] = p.value })
  const data = [...rows.values()].sort((a, b) => (a.day < b.day ? -1 : 1))
  const facts = new Map(planned.map((p) => [p.day, p.label]))
  const range = metric !== "attendance" && metric !== "headcount" ? 0 : Math.max(0, Math.floor((Math.min(...data.flatMap((r) => [r.actual ?? Infinity, r.wide?.[0] ?? Infinity, ...extra.map((_, i) => r[`x${i}`] ?? Infinity)])) * 0.95) / 5) * 5)

  const ticks = metric === "attendance" ? Array.from({ length: Math.floor((100 - range) / (range < 60 ? 10 : 5)) + 1 }, (_, i) => 100 - i * (range < 60 ? 10 : 5)).reverse() : undefined

  const Icon = table ? ChartNoAxesColumn : Table2
  const legend = [actual.length > 0 && { name: "Actual", mark: <Dash color={INK} /> }, ahead.length > 0 && { name: "Forecast", mark: <Dash color={BLUE} dashed /> }, ahead.length > 0 && { name: "Likely (8 in 10)", mark: <Box color={MID} /> }, ahead.length > 0 && { name: "Possible (95 in 100)", mark: <Box color={PALE} /> }, ...extra.map((x) => ({ name: x.name, mark: <Dash color={x.color} dashed /> }))].flatMap((l) => l || [])
  return (
    <section aria-label={title} className="space-y-3 rounded-2xl border border-line bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-[15px] font-semibold text-ink">{title}</h2><p className="mt-0.5 text-xs text-muted">{sub}</p></div>
        <button type="button" onClick={() => setTable(!table)} title={table ? "Show the chart" : "View as table"} aria-label={`${table ? "Show the chart" : "View as table"}: ${title}`} className="-mr-1 -mt-1 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink"><Icon className="h-4 w-4" aria-hidden /></button>
      </div>
      {table ? (
        <ForecastTable metric={metric} title={title} data={data} last={last} extra={extra} facts={facts} short={(d) => show.day(d, monthly ? { month: "long", year: "numeric" } : { weekday: METRICS[metric].step === "day" ? "short" : undefined, day: "numeric", month: "short", year: "numeric" })} />
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">{legend.map((l, i) => <li key={l.name + i} className="flex items-center gap-1.5">{l.mark}{l.name}</li>)}</ul>
          <div ref={scroller} className="overflow-x-auto [scrollbar-width:thin]"><div className="h-72 min-w-[34rem]" role="group" aria-label={`${title}. ${sub}. The table view has all values.`}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                <CartesianGrid vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="day" tick={axis} {...plain} minTickGap={28} dy={6} tickFormatter={short} />
                <YAxis tick={axis} {...plain} width={48} allowDecimals={false} ticks={ticks} domain={[range, metric === "attendance" ? 100 : "auto"]} allowDataOverflow={false} tickFormatter={(v: number) => (metric === "attendance" ? `${v}%` : v >= 10_000 ? new Intl.NumberFormat("en", { notation: "compact" }).format(v) : v.toLocaleString("en-IN"))} />
                <Tooltip cursor={{ stroke: GREY }} content={({ active, payload }) => {
                  const r = active ? (payload?.[0]?.payload as Item | undefined) : undefined
                  if (!r) return null
                  const join = r.day === last?.day // here the dashed line only touches the known one
                  return (
                    <div className="max-w-64 space-y-0.5 rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink shadow-lg">
                      <p className="font-semibold">{show.day(r.day, monthly ? { month: "long", year: "numeric" } : { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p>
                      {r.actual !== undefined && <p>Actual <b>{text(r.actual)}</b></p>}
                      {!join && r.forecast !== undefined && <><p>Forecast <b>{text(r.forecast)}</b></p><p className="text-muted">Likely {say(metric, r.likely![0])} to {say(metric, r.likely![1])}</p></>}
                      {!join && extra.map((x, i) => r[`x${i}`] !== undefined && <p key={x.name + i}>{x.name} <b>{text(r[`x${i}`]!)}</b></p>)}
                      {facts.has(r.day) && <p className="text-muted">Already planned: {facts.get(r.day)}</p>}
                    </div>
                  )
                }} />
                <Area dataKey="wide" stroke="none" fill={PALE} fillOpacity={1} isAnimationActive={false} activeDot={false} />
                <Area dataKey="likely" stroke="none" fill={MID} fillOpacity={1} isAnimationActive={false} activeDot={false} />
                {last && ahead.length > 0 && <ReferenceLine x={last.day} stroke={GREY} strokeDasharray="3 3" />}
                <Line dataKey="forecast" stroke={BLUE} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
                <Line dataKey="actual" stroke={INK} strokeWidth={2} dot={false} isAnimationActive={false} />
                {extra.map((x, i) => <Line key={x.name + i} dataKey={`x${i}`} stroke={x.color} strokeWidth={2} strokeDasharray={dashOf(x.color)} dot={x.points.length < 3} isAnimationActive={false} />)}
              </ComposedChart>
            </ResponsiveContainer>
          </div></div>
        </>
      )}
    </section>
  )
}
/**
 * The chart as a table: the forecast first, newest on top, then what happened. One value column, so no cell is empty
 * for half the rows; the change from the step before; and the likely range as a small band on the same scale.
 */
function ForecastTable({ metric, title, data, last, extra, facts, short }: { metric: Metric; title: string; data: Item[]; last?: Point; extra: Extra[]; facts: Map<string, string>; short: (d: string) => string }) {
  const rows = data.map((r, i) => {
    const known = r.actual !== undefined, value = known ? r.actual! : r.forecast
    let prev: number | undefined
    for (let j = i - 1; j >= 0 && prev === undefined; j--) prev = data[j].actual ?? data[j].forecast
    return { r, known, value, change: value !== undefined && prev !== undefined ? value - prev : undefined }
  }).filter((x) => x.value !== undefined || extra.some((_, i) => x.r[`x${i}`] !== undefined))
  const ahead = rows.filter((x) => !x.known).reverse(), past = rows.filter((x) => x.known).reverse()
  const lows = ahead.map((x) => x.r.likely?.[0] ?? x.value!), highs = ahead.map((x) => x.r.likely?.[1] ?? x.value!)
  const min = Math.min(...lows), max = Math.max(...highs), span = max - min || 1
  const pos = (v: number) => ((v - min) / span) * 100
  const delta = (c?: number) => c === undefined || Math.abs(c) < 0.05 ? <span className="text-[#9aa5b1]">–</span> : <span className={c > 0 ? "text-[#1a7f5a]" : "text-[#b42318]"}>{c > 0 ? "+" : "−"}{say(metric, Math.abs(c)).replace("%", " pt")}</span>
  const cols = 4 + extra.length
  const group = (label: string, note: string, tone: string) => <tr><th colSpan={cols} scope="colgroup" className={`px-3 pb-1.5 pt-3 text-left text-[11px] font-bold uppercase tracking-wide ${tone}`}>{label} <span className="font-medium normal-case tracking-normal text-muted">{note}</span></th></tr>
  const line = (x: (typeof rows)[number]) => {
    const r = x.r, fact = facts.get(r.day)
    return (
      <tr key={r.day} className={`border-b border-[#f1f3f5] last:border-0 hover:bg-[#f8fafc] ${x.known ? "" : "bg-[#f7f9fd]"}`}>
        <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-left font-medium">{short(r.day)}{fact && <span className="mt-0.5 block text-[11px] font-normal text-[#006045]">{fact}</span>}</th>
        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums"><span className="inline-flex items-center gap-2">{x.value !== undefined && <span className={`font-semibold ${x.known ? "text-ink" : "text-[#2e4a75]"}`}>{x.known ? "" : "≈ "}{say(metric, x.value)}</span>}<span aria-hidden className={`h-2 w-2 rounded-full ${x.known ? "bg-[#0a2735]" : "border-2 border-[#3a5a8c] bg-white"}`} /></span><span className="sr-only">{x.known ? "actual" : "forecast"}</span></td>
        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-xs">{delta(x.change)}</td>
        <td className="px-3 py-2.5">{!x.known && r.likely ? (
          <span className="flex items-center justify-end gap-3">
            <span aria-hidden className="relative hidden h-2 w-28 rounded-full bg-[#eef1f4] sm:block"><span className="absolute inset-y-0 rounded-full bg-[#b3c8e6]" style={{ left: `${pos(r.likely[0])}%`, width: `${Math.max(3, pos(r.likely[1]) - pos(r.likely[0]))}%` }} /><span className="absolute -inset-y-0.5 w-0.5 rounded bg-[#3a5a8c]" style={{ left: `${pos(x.value!)}%` }} /></span>
            <span className="whitespace-nowrap tabular-nums text-[#374151]">{say(metric, r.likely[0])} – {say(metric, r.likely[1])}</span>
          </span>
        ) : <span className="block text-right text-[#9aa5b1]">{x.known ? "Known" : ""}</span>}</td>
        {extra.map((e, i) => <td key={e.name + i} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{r[`x${i}`] === undefined ? "" : say(metric, r[`x${i}`]!)}</td>)}
      </tr>
    )
  }
  return (
    <div className="max-h-[26rem] overflow-auto rounded-xl border border-line [scrollbar-width:thin]">
      <table className="w-full text-[13px] text-ink">
        <caption className="sr-only">{title}{last ? `, actual values up to ${last.day}, then the forecast` : ""}</caption>
        <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_#e5e7eb]"><tr className="text-xs text-muted">
          <th scope="col" className="px-3 py-2.5 text-left font-semibold">{METRICS[metric].step === "month" ? "Month" : METRICS[metric].step === "week" ? "Week of" : "Day"}</th>
          <th scope="col" className="px-3 py-2.5 text-right font-semibold">Value</th>
          <th scope="col" className="px-3 py-2.5 text-right font-semibold">Change</th>
          <th scope="col" className="px-3 py-2.5 text-right font-semibold">Likely range <span className="font-normal">(8 in 10)</span></th>
          {extra.map((e) => <th key={e.name} scope="col" className="px-3 py-2.5 text-right font-semibold">{e.name}</th>)}
        </tr></thead>
        <tbody>
          {ahead.length > 0 && group("Forecast", "newest first", "text-[#2e4a75]")}
          {ahead.map(line)}
          {past.length > 0 && group("What happened", "newest first", "text-[#374151]")}
          {past.map(line)}
        </tbody>
      </table>
    </div>
  )
}

const dashOf = (color: string) => (color === GREEN ? undefined : color === AMBER ? "14 6" : "6 4") // a scenario: amber, long dashes
const Dash = ({ color, dashed = false }: { color: string; dashed?: boolean }) => <svg aria-hidden width="22" height="8"><line x1="0" y1="4" x2="22" y2="4" stroke={color} strokeWidth="2" strokeDasharray={dashed ? (color === AMBER ? "8 3" : dashOf(color)) : undefined} /></svg>
const Box = ({ color }: { color: string }) => <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
export { AMBER, GREEN }

/** A small line without axes, for the cards of the overview. */
export function Spark({ actual, ahead }: { actual: Point[]; ahead: Point[] }) {
  const all = [...actual, ...ahead], n = all.length
  if (n < 2) return null
  const low = Math.min(...all.map((p) => p.value)), size = Math.max(...all.map((p) => p.value)) - low || 1
  const line = (list: Point[], from: number) => list.map((p, i) => `${(((from + i) / (n - 1)) * 200).toFixed(1)},${(38 - ((p.value - low) / size) * 34).toFixed(1)}`).join(" ")
  return (
    <svg aria-hidden viewBox="0 0 200 40" preserveAspectRatio="none" className="h-10 w-full">
      <polyline points={line(actual, 0)} fill="none" stroke={INK} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <polyline points={line([...actual.slice(-1), ...ahead], actual.length - 1)} fill="none" stroke={BLUE} strokeWidth="2" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
