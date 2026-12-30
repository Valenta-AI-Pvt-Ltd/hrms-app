"use client"

import { Component, useState } from "react"
import { AlertTriangle, ChartNoAxesColumn, EyeOff, Table2 } from "lucide-react"
import { Legend, Plot } from "@/components/analytics/charts"
import { show, withUnit, type Chart, type Row } from "@/lib/analytics/view"
import { cn } from "@/lib/utils"

/** The frame of every chart: title, legend, the plot or its table, and what to say when there is nothing to draw. */
export function ChartCard({ chart, onPick, onClear, className }: { chart: Chart; onPick?: (row: Row) => void; onClear?: () => void; className?: string }) {
  const [table, setTable] = useState(false)
  const empty = !chart.hidden && !chart.rows.some((r) => chart.series.some((s) => Number(r[s.key] ?? 0) !== 0))
  const Icon = table ? ChartNoAxesColumn : Table2
  return (
    <section aria-label={chart.title} className={cn("flex h-[340px] flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-base font-bold text-ink">{chart.title}</h2><p className="mt-0.5 text-xs text-muted">{chart.sub}</p></div>
        {!chart.hidden && !empty && <button type="button" onClick={() => setTable(!table)} title={table ? "Show the chart" : "View as table"} aria-label={`${table ? "Show the chart" : "View as table"}: ${chart.title}`} className="-mr-1 -mt-1 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink"><Icon className="h-4 w-4" aria-hidden /></button>}
      </div>
      {!table && !empty && !chart.hidden && <Legend chart={chart} />}
      {/* Only the table scrolls. A scrollbar around the plot changes its size, the plot redraws to fit, and the two chase each other. */}
      <div className={cn("min-h-0 flex-1", table ? "overflow-y-auto [scrollbar-width:thin]" : "overflow-hidden")}>
        {chart.hidden ? <Quiet icon={EyeOff} title="Hidden">{chart.hidden}</Quiet> : empty ? <Quiet icon={ChartNoAxesColumn} title="Nothing in this period" action={onClear && { label: "Clear filters", run: onClear }}>{onClear ? "Try a longer period or fewer filters." : "Try a longer period."}</Quiet> : table ? <ChartTable chart={chart} /> : (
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

function ChartTable({ chart }: { chart: Chart }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px] text-ink">
        <caption className="sr-only">{chart.title}</caption>
        <thead><tr className="border-b border-line text-xs text-muted"><th scope="col" className="py-1.5 pr-3 text-left font-semibold"><span className="sr-only">Group</span></th>{chart.series.map((s) => <th key={s.key} scope="col" className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">{s.name}</th>)}</tr></thead>
        <tbody>{chart.rows.map((r) => <tr key={r.label} className="border-b border-line last:border-0"><th scope="row" className="py-1.5 pr-3 text-left font-medium">{r.label}</th>{chart.series.map((s) => <td key={s.key} className="px-2 py-1.5 text-right tabular-nums">{show(r[s.key] as number | null, chart.unit)}</td>)}</tr>)}</tbody>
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
