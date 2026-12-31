"use client"

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { show, withUnit, type Chart, type Row } from "@/lib/analytics/view"
import { cn } from "@/lib/utils"

/*
 * How each kind of chart is drawn. Colours and rules: docs/hrms-analytics-context/chart-visualization-guidelines.md.
 * The six colours were tested for colour blindness as a set and in this order; do not change one alone.
 */
export const COLORS = ["#3a6fb5", "#d97706", "#0f9f8f", "#8b5cf6", "#e0527a", "#6b9b1e"]
const GREY = "#99a1af"
const ONE = "#3a5a8c" // a single series
const SHADES = ["#e8eef7", "#c9d8ee", "#9db8e0", "#6b86b3", "#3a5a8c", "#2e4a75"]
/** The same thing has the same colour on every page. */
const FIXED: Record<string, string> = { present: "#3a6fb5", Office: "#3a6fb5", Home: "#0f9f8f", leave: "#8b5cf6", "On leave": "#8b5cf6", absent: "#d97706", over: "#e0527a", Absent: "#d97706", Other: GREY, "Not recorded": GREY, "Other leave": GREY, joined: "#3a6fb5", left: "#d97706", used: "#3a6fb5", waiting: "#d97706", done: "#0f9f8f", open: "#3a6fb5", late: "#d97706", Approved: "#0f9f8f", Waiting: "#d97706", Rejected: "#e0527a" }
const colorOf = (key: string, i: number) => FIXED[key] ?? COLORS[i % COLORS.length]
/** Used and left: what is left is the pale rest of the bar. */
export const barColor = (c: Chart, key: string, i: number) => (c.series.length === 1 ? ONE : c.id === "LV-C7" && key === "left" ? "#c9d8ee" : colorOf(key, i))

const axis = { fontSize: 12, fill: "#4b5563" } as const
/** 30,000 becomes 30K: long numbers do not fit beside the chart. */
const tick = (v: number, unit: Chart["unit"]) => (v >= 10_000 ? new Intl.NumberFormat("en", { notation: "compact" }).format(v) : show(v, unit))
const plain = { tickLine: false, axisLine: false } as const
/** Recharts passes every field of a row on as a prop, and React would take "ref" for its own. */
const plotted = (rows: Row[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "ref")))
type Props = { chart: Chart; onPick?: (row: Row) => void }

type TipItem = { name?: unknown; value?: unknown; color?: string; payload?: unknown }
function Tip({ active, payload, label, unit }: { active?: boolean; payload?: readonly TipItem[]; label?: unknown; unit: Chart["unit"] }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink shadow-lg">
      {label !== undefined && label !== "" && <p className="mb-1 font-semibold">{String(label)}</p>}
      {payload.map((p, i) => <p key={i} className="flex items-center gap-2"><span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: p.color }} />{String(p.name)}<b className="ml-auto pl-3 font-semibold">{withUnit(p.value as number | null, unit)}</b></p>)}
    </div>
  )
}

export function Plot({ chart, onPick }: Props) {
  switch (chart.kind) {
    case "line":
    case "area": return <Trend chart={chart} onPick={onPick} />
    case "bars":
    case "stacked": return <Columns chart={chart} onPick={onPick} />
    case "donut": return <Donut chart={chart} onPick={onPick} />
    case "heat": return <Heat chart={chart} />
    default: return <Rows chart={chart} onPick={onPick} />
  }
}

function Trend({ chart, onPick }: Props) {
  const { series, rows, unit, scale } = chart
  const pick = onPick && ((s: { activeTooltipIndex?: number | string | null }) => { const r = rows[Number(s.activeTooltipIndex)]; if (r?.ref) onPick(r) })
  const inside = (
    <>
      <CartesianGrid vertical={false} stroke="#e5e7eb" />
      <XAxis dataKey="label" tick={axis} {...plain} minTickGap={24} dy={6} />
      <YAxis tick={axis} {...plain} width={44} allowDecimals={false} domain={scale ?? [0, "auto"]} tickFormatter={(v: number) => tick(v, unit)} />
      <Tooltip content={(p) => <Tip {...p} unit={unit} />} cursor={{ stroke: GREY }} />
    </>
  )
  const common = { data: plotted(rows), margin: { top: 8, right: 12, bottom: 4, left: 0 }, onClick: pick, className: onPick && "cursor-pointer" }
  // Straight lines and real gaps: a curve would show values nobody measured
  return (
    <ResponsiveContainer width="100%" height="100%">
      {chart.kind === "area" ? (
        <AreaChart {...common}>{inside}{series.map((s) => <Area key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={ONE} strokeWidth={2} fill={SHADES[0]} fillOpacity={1} isAnimationActive={false} />)}</AreaChart>
      ) : (
        <LineChart {...common}>{inside}{series.map((s, i) => <Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={series.length === 1 ? ONE : colorOf(s.key, i)} strokeWidth={2} dot={rows.length < 3} activeDot={{ r: 4 }} isAnimationActive={false} />)}</LineChart>
      )}
    </ResponsiveContainer>
  )
}

function Columns({ chart, onPick }: Props) {
  const { series, rows, unit, scale } = chart
  const stacked = chart.kind === "stacked"
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={plotted(rows)} margin={{ top: 8, right: 12, bottom: 4, left: 0 }} barGap={2} className={onPick && "cursor-pointer"} onClick={onPick && ((s) => { const r = rows[Number(s.activeTooltipIndex)]; if (r?.ref) onPick(r) })}>
        <CartesianGrid vertical={false} stroke="#e5e7eb" />
        <XAxis dataKey="label" tick={axis} {...plain} minTickGap={8} dy={6} />
        <YAxis tick={axis} {...plain} width={44} allowDecimals={false} {...(scale ? { domain: scale, allowDataOverflow: true } : {})} tickFormatter={(v: number) => tick(v, unit)} />
        <Tooltip content={(p) => <Tip {...p} unit={unit} />} cursor={{ fill: "#f4f6f8" }} />
        {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={barColor(chart, s.key, i)} stackId={stacked ? "all" : undefined} maxBarSize={40} radius={!stacked || i === series.length - 1 ? [4, 4, 0, 0] : 0} stroke={stacked ? "#ffffff" : undefined} strokeWidth={stacked ? 1 : 0} isAnimationActive={false} />)}
      </BarChart>
    </ResponsiveContainer>
  )
}

function Donut({ chart, onPick }: Props) {
  const { rows, unit } = chart
  const key = chart.series[0].key
  const n = (r: Row) => Number(r[key] ?? 0)
  const total = rows.reduce((a, r) => a + n(r), 0)
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 sm:flex-row">
      <div className="relative h-36 w-36 flex-shrink-0" aria-hidden>
        <PieChart width={144} height={144}>
          <Pie data={plotted(rows)} dataKey={key} nameKey="label" innerRadius={50} outerRadius={70} startAngle={90} endAngle={-270} paddingAngle={rows.length > 1 ? 1.5 : 0} stroke="none" isAnimationActive={false}>
            {rows.map((r, i) => <Cell key={r.label} fill={colorOf(r.label, i)} />)}
          </Pie>
          <Tooltip content={(p) => <Tip {...p} label="" unit={unit} />} />
        </PieChart>
        <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><b className="text-xl font-semibold tabular-nums text-ink">{show(total, unit)}</b><span className="text-[11px] text-muted">{unit}</span></span>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1">
        {rows.map((r, i) => {
          const inner = <><span aria-hidden className="h-2.5 w-2.5 flex-shrink-0 rounded-sm" style={{ background: colorOf(r.label, i) }} /><span className="min-w-0 flex-1 truncate text-left" title={r.label}>{r.label}</span><span className="tabular-nums text-muted">{total ? Math.round((n(r) / total) * 100) : 0}%</span><b className="w-10 text-right font-semibold tabular-nums">{show(n(r), unit)}</b></>
          const cls = "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] text-ink"
          return <li key={r.label}>{onPick && r.ref ? <button type="button" onClick={() => onPick(r)} className={cn(cls, "hover:bg-page")}>{inner}</button> : <span className={cls}>{inner}</span>}</li>
        })}
      </ul>
    </div>
  )
}

/** Bars from the same left edge, with the name and number as text: easy to compare and to read aloud. */
function Rows({ chart, onPick }: Props) {
  const { rows, series, unit } = chart
  const total = (r: Row) => series.reduce((a, s) => a + Number(r[s.key] ?? 0), 0)
  const top = unit === "percent" ? 100 : Math.max(1, ...rows.map(total))
  return (
    <ul className="flex min-h-full flex-col justify-evenly gap-1">
      {rows.map((r) => {
        const inner = (
          <>
            <span className="w-28 flex-shrink-0 truncate text-left sm:w-36" title={r.label}>{r.label}</span>
            <span className="flex h-3.5 flex-1 gap-0.5 rounded bg-page" aria-hidden>{series.map((s, i) => { const v = Number(r[s.key] ?? 0); return v > 0 && <span key={s.key} title={`${s.name}: ${withUnit(v, unit)}`} className="h-full rounded" style={{ width: `${(v / top) * 100}%`, background: barColor(chart, s.key, i) }} /> })}</span>
            <b className="w-14 flex-shrink-0 text-right font-semibold tabular-nums">{show(total(r), unit)}</b>
          </>
        )
        const cls = "flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-[13px] text-ink"
        return <li key={r.label}>{onPick && r.ref ? <button type="button" onClick={() => onPick(r)} className={cn(cls, "hover:bg-page")}>{inner}</button> : <span className={cls}>{inner}</span>}</li>
      })}
    </ul>
  )
}

function Heat({ chart }: Props) {
  const { rows, series, unit } = chart
  const all = rows.flatMap((r) => series.flatMap((s) => (typeof r[s.key] === "number" ? [r[s.key] as number] : [])))
  const [low, high] = [Math.min(...all), Math.max(...all)]
  const shade = (v: number) => SHADES[high === low ? 3 : Math.min(SHADES.length - 1, Math.floor(((v - low) / (high - low)) * SHADES.length))]
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="min-h-0 flex-1 overflow-x-auto [scrollbar-width:thin]">
        <div className="grid h-full min-w-full gap-1" style={{ gridTemplateColumns: `5.5rem repeat(${series.length}, minmax(24px, 1fr))`, gridTemplateRows: `repeat(${rows.length}, minmax(24px, 1fr)) auto` }} aria-hidden>
          {rows.map((r) => [
            <span key={r.label} className="sticky left-0 flex items-center bg-white text-xs text-muted">{r.label}</span>,
            ...series.map((s) => { const v = r[s.key]; return typeof v === "number" ? <span key={s.key} title={`${r.label}, ${s.name}: ${withUnit(v, unit)}`} className="rounded" style={{ background: shade(v) }} /> : <span key={s.key} title={`${r.label}, ${s.name}: no data`} className="rounded border border-dashed border-line" /> }),
          ])}
          <span />
          {series.map((s, i) => <span key={s.key} className="whitespace-nowrap text-[11px] text-muted">{i % Math.ceil(series.length / 8) === 0 ? s.name : ""}</span>)}
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted" aria-hidden>{show(low, unit)} {SHADES.map((c) => <span key={c} className="h-2.5 w-5 rounded-sm" style={{ background: c }} />)} {show(high, unit)}</p>
    </div>
  )
}

export function Legend({ chart }: { chart: Chart }) {
  if (chart.series.length < 2 || chart.kind === "heat" || chart.kind === "donut") return null
  return <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">{chart.series.map((s, i) => <li key={s.key} className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: barColor(chart, s.key, i) }} />{s.name}</li>)}</ul>
}
