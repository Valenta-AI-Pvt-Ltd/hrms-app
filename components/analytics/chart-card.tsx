"use client"

import { Component, useState } from "react"
import { AlertTriangle, ChartNoAxesColumn, EyeOff, Table2 } from "lucide-react"
import { Legend, Plot, barColor } from "@/components/analytics/charts"
import { show, withUnit, type Chart, type Row } from "@/lib/analytics/view"
import { cn } from "@/lib/utils"

/** The frame of every chart: title, legend, the plot or its table, and what to say when there is nothing to draw. */
export function ChartCard({ chart, onPick, onClear, className }: { chart: Chart; onPick?: (row: Row) => void; onClear?: () => void; className?: string }) {
  const [table, setTable] = useState(false)
  const empty = !chart.hidden && !chart.rows.some((r) => chart.series.some((s) => Number(r[s.key] ?? 0) !== 0))
  const Icon = table ? ChartNoAxesColumn : Table2
  return (
    <section aria-label={chart.title} className={cn("flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:p-5", table ? "min-h-[340px]" : "h-[340px]", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-base font-bold text-ink">{chart.title}</h2><p className="mt-0.5 text-xs text-muted">{chart.sub}</p></div>
        {!chart.hidden && !empty && <button type="button" onClick={() => setTable(!table)} title={table ? "Show the chart" : "View as table"} aria-label={`${table ? "Show the chart" : "View as table"}: ${chart.title}`} className="-mr-1 -mt-1 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink"><Icon className="h-4 w-4" aria-hidden /></button>}
      </div>
      {!table && !empty && !chart.hidden && <Legend chart={chart} />}
      {/* Only the table scrolls. A scrollbar around the plot changes its size, the plot redraws to fit, and the two chase each other. */}
      <div className={cn("min-h-0 flex-1", table ? "" : "overflow-hidden")}>
        {chart.hidden ? <Quiet icon={EyeOff} title="Hidden">{chart.hidden}</Quiet> : empty ? <Quiet icon={ChartNoAxesColumn} title="Nothing in this period" action={onClear && { label: "Clear filters", run: onClear }}>{onClear ? "Try another period or fewer filters." : "Try another period."}</Quiet> : table ? <ChartTable chart={chart} /> : (
          <Safe key={chart.id}><div className="h-full" role="group" aria-label={describe(chart)}><Plot chart={chart} onPick={onPick} /></div></Safe>
        )}
      </div>
      {chart.note && !chart.hidden && <p className="text-xs text-muted">{chart.note}</p>}
    </section>
  )
}

/** For screen readers: the first and last value of a line, the biggest part of anything else. */
function describe(c: Chart): string {
  const key = c.series[0]?.key
  const known = c.rows.filter((r) => typeof r[key] === "number")
  if (!known.length || c.kind === "heat") return `${c.title}. ${c.sub}. The table view has all values.`
  if (c.kind === "line" || c.kind === "area") return `${c.title}: from ${withUnit(known[0][key] as number, c.unit)} in ${known[0].label} to ${withUnit(known.at(-1)![key] as number, c.unit)} in ${known.at(-1)!.label}. The table view has all values.`
  const top = [...known].sort((a, b) => Number(b[key]) - Number(a[key]))[0]
  return `${c.title}: ${top.label} has the most, ${withUnit(top[key] as number, c.unit)}. The table view has all values.`
}

/** Counts over time or groups add up; levels (a headcount at month end), shares and averages do not. */
const adds = (c: Chart) => !["line", "area", "heat"].includes(c.kind) && !["percent", "hours", "years"].includes(c.unit)

/** The chart as a table that fits its card: a bar beside each value, zeros quiet, the largest in bold, and a total when it means something. */
function ChartTable({ chart }: { chart: Chart }) {
  const { rows, series, unit } = chart
  const num = (r: Row, k: string) => (typeof r[k] === "number" ? (r[k] as number) : null)
  const one = series.length === 1
  const top = Math.max(0, ...rows.flatMap((r) => series.map((s) => num(r, s.key) ?? 0)))
  const total = adds(chart) ? series.map((s) => rows.reduce((t, r) => t + (num(r, s.key) ?? 0), 0)) : null
  // Over time, the change from the row before says more than the value alone
  const trend = one && (chart.kind === "line" || chart.kind === "area")
  const change = (i: number) => { const a = i ? num(rows[i - 1], series[0].key) : null, b = num(rows[i], series[0].key); return a === null || b === null ? null : b - a }
  const cell = (v: number | null) => <span className={cn("tabular-nums", v === null || v === 0 ? "text-[#9aa5b1]" : v === top && top > 0 ? "font-bold text-ink" : "text-ink")}>{show(v, unit)}</span>
  return (
    <div className="max-h-[22rem] overflow-auto rounded-xl border border-line [scrollbar-width:thin]">
    <table className="w-full text-[13px] text-ink">
      <caption className="sr-only">{chart.title}</caption>
      <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_#e5e7eb]"><tr className="text-xs text-muted">
        <th scope="col" className="py-2.5 pl-3 pr-3 text-left font-semibold"><span className="sr-only">Group</span></th>
        {one ? <th scope="col" className="py-2.5 pl-2 pr-3 text-right font-semibold">{series[0].name}</th>
          : series.map((s, i) => <th key={s.key} scope="col" className="px-2 py-2.5 text-right font-semibold last:pr-3"><span className="inline-flex items-center gap-1.5 whitespace-nowrap">{chart.kind !== "heat" && <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: barColor(chart, s.key, i) }} />}{s.name}</span></th>)}
        {trend && <th scope="col" className="py-2.5 pl-2 pr-3 text-right font-semibold">Change</th>}
      </tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.label} className="border-b border-[#f1f3f5] last:border-0 hover:bg-[#f8fafc]">
          <th scope="row" className="w-[38%] py-2.5 pl-3 pr-3 text-left font-medium">{r.label}</th>
          {one ? (() => { const v = num(r, series[0].key); return (
            <td className="py-2.5 pl-2 pr-3"><span className="flex items-center gap-3"><span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-[#f1f3f5]">{v !== null && v > 0 && top > 0 && <span className="block h-full rounded-full" style={{ width: `${Math.max(3, (v / top) * 100)}%`, background: barColor(chart, series[0].key, 0) }} />}</span><span className="w-12 text-right">{cell(v)}</span></span></td>
          ) })() : series.map((s) => <td key={s.key} className="px-2 py-2.5 text-right last:pr-3">{cell(num(r, s.key))}</td>)}
          {trend && (() => { const c = change(i); return <td className="whitespace-nowrap py-2.5 pl-2 pr-3 text-right text-xs tabular-nums">{c === null || c === 0 ? <span className="text-[#9aa5b1]">–</span> : <span className={c > 0 ? "text-[#1a7f5a]" : "text-[#b42318]"}>{c > 0 ? "+" : "−"}{show(Math.abs(c), unit)}</span>}</td> })()}
        </tr>
      ))}</tbody>
      {total && rows.length > 1 && <tfoot className="sticky bottom-0 bg-[#f8fafc]"><tr className="border-t border-line">
        <th scope="row" className="py-2.5 pl-3 pr-3 text-left text-xs font-semibold uppercase tracking-wide text-muted">Total</th>
        {one ? <td className="py-2.5 pl-2 pr-3 text-right font-bold tabular-nums">{show(total[0], unit)}</td> : total.map((t, i) => <td key={series[i].key} className="px-2 py-2.5 text-right font-bold tabular-nums last:pr-3">{show(t, unit)}</td>)}
      </tr></tfoot>}
    </table>
    </div>
  )
}

/** What a card says in place of a chart: a short title, one line, and what helps. */
export function Quiet({ icon: Icon, title, children, action }: { icon: React.ComponentType<{ className?: string }>; title?: string; children: React.ReactNode; action?: { label: string; run: () => void } }) {
  return (
    <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2.5 rounded-xl bg-[#f8fafb] px-4 py-4 text-center">
      <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-line bg-white text-muted"><Icon className="h-5 w-5" /></span>
      {title && <b className="text-[15px] font-semibold text-ink">{title}</b>}
      <div className="max-w-sm text-[13px] leading-relaxed text-muted">{children}</div>
      {action && <button type="button" onClick={action.run} className="inline-flex min-h-9 items-center rounded-[10px] border border-gray-300 bg-white px-3 text-[13px] font-semibold text-ink hover:border-brand hover:text-brand">{action.label}</button>}
    </div>
  )
}

/** One broken chart must not take the page down. */
class Safe extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <Quiet icon={AlertTriangle} title="This card did not load" action={{ label: "Try again", run: () => this.setState({ failed: false }) }}>The rest of the page keeps working.</Quiet> : this.props.children
  }
}
