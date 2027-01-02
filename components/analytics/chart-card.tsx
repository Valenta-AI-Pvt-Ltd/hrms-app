"use client"

import { Component, useState } from "react"
import { AlertTriangle, ChartNoAxesColumn, EyeOff, Table2 } from "lucide-react"
import { Legend, Plot } from "@/components/analytics/charts"
import { show, withUnit, type Chart, type Row } from "@/lib/analytics/view"
import { cn } from "@/lib/utils"

/** The frame of every chart: title, legend, the plot or its table, and what to say when there is nothing to draw. */
export function ChartCard({ chart, onPick, className }: { chart: Chart; onPick?: (row: Row) => void; className?: string }) {
  const [table, setTable] = useState(false)
  const empty = !chart.hidden && !chart.rows.some((r) => chart.series.some((s) => Number(r[s.key] ?? 0) !== 0))
  const Icon = table ? ChartNoAxesColumn : Table2
  return (
    <section aria-label={chart.title} className={cn("flex h-[340px] flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-[15px] font-semibold text-ink">{chart.title}</h2><p className="mt-0.5 text-xs text-muted">{chart.sub}</p></div>
        {!chart.hidden && !empty && <button type="button" onClick={() => setTable(!table)} title={table ? "Show the chart" : "View as table"} aria-label={`${table ? "Show the chart" : "View as table"}: ${chart.title}`} className="-mr-1 -mt-1 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink"><Icon className="h-4 w-4" aria-hidden /></button>}
      </div>
      {!table && !empty && !chart.hidden && <Legend chart={chart} />}
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        {chart.hidden ? <Quiet icon={EyeOff}>{chart.hidden}</Quiet> : empty ? <Quiet icon={ChartNoAxesColumn}>Nothing in this period.</Quiet> : table ? <ChartTable chart={chart} /> : (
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

export function Quiet({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-2.5 px-4 text-center"><span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-xl bg-page text-muted"><Icon className="h-5 w-5" /></span><p className="max-w-xs text-sm text-muted">{children}</p></div>
}

/** One broken chart must not take the page down. */
class Safe extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <Quiet icon={AlertTriangle}>This chart could not be loaded. <button type="button" onClick={() => this.setState({ failed: false })} className="font-semibold text-brand hover:underline">Try again</button></Quiet> : this.props.children
  }
}
