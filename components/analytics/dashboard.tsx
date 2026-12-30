"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, ChevronRight, Clock, Info, Lightbulb, Loader2 } from "lucide-react"
import { ChartCard } from "@/components/analytics/chart-card"
import { FilterBar } from "@/components/analytics/filter-bar"
import { Panel } from "@/components/it-assets/panel"
import type { Insight } from "@/lib/analytics/insights"
import type { Filters } from "@/lib/analytics/period"
import { change, show, type Behind, type Chart, type Figure, type Table } from "@/lib/analytics/view"
import { cn } from "@/lib/utils"
import { peopleBehindAction } from "@/server/actions/analytics"
import type { BehindRow, Page } from "@/server/analytics/views"
import type { FilterOptions } from "@/server/analytics/scope"

/** Which charts are wide, and which stand three in a row. The others take half. */
const WIDE = ["AT-C1", "AT-C4", "LV-C5", "RC-C7", "PY-C7", "PF-C6"]
const THIRD = ["WF-C6", "WF-C7", "WF-C2"]

type Props = { orgSlug: string; page: Page; period: { preset: string; from: string; to: string }; today: string; filters: Filters; options: FilterOptions }
type Open = { title: string; rows: BehindRow[]; more: number } | "loading" | { error: string }

export function Dashboard({ orgSlug, page, period, today, filters, options }: Props) {
  const router = useRouter()
  const path = usePathname()
  const sp = useSearchParams()
  const [pending, start] = useTransition()
  const [open, setOpen] = useState<Open | null>(null)

  const set = (values: Record<string, string>) => {
    const p = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(values)) if (v) p.set(k, v); else p.delete(k)
    start(() => router.push(`${path}?${p}`, { scroll: false }))
  }
  const behind = async (what: Behind, on?: string) => {
    setOpen("loading")
    const r = await peopleBehindAction(orgSlug, what, Object.fromEntries(sp), on).catch(() => null)
    setOpen(r?.ok ? r.data : { error: r?.message ?? "The list could not be loaded. Check your connection and try again." })
  }
  const pickOf = (c: Chart) => (c.behind ? (r: { ref?: string }) => void behind(c.behind!, r.ref) : c.filter ? (r: { ref?: string }) => r.ref && set({ [c.filter!]: r.ref }) : undefined)
  const { missing, insights } = page
  const [first, ...rest] = page.charts

  return (
    <div className="space-y-5">
      <FilterBar key={`${period.preset}${period.from}${period.to}`} preset={period.preset} from={period.from} to={period.to} today={today} filters={filters} options={options} pending={pending} onSet={set} />
      <div aria-busy={pending} className={cn("space-y-5 transition-opacity", pending && "opacity-50")}>
        {missing && (
          <section className="flex items-start gap-4 rounded-2xl border border-line bg-white p-5">
            <span aria-hidden className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-brand-tint text-brand"><Clock className="h-5 w-5" /></span>
            <div><h2 className="text-[15px] font-semibold text-ink">{missing.title}</h2><p className="mt-1 max-w-3xl text-sm text-muted">{missing.text}</p></div>
          </section>
        )}
        <section aria-label="Key figures" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{page.figures.map((f) => <FigureCard key={f.id} figure={f} onOpen={f.behind && f.value ? () => void behind(f.behind!) : undefined} />)}</section>
        {page.notes.length > 0 && <ul className="space-y-1 text-[13px] text-muted">{page.notes.map((n) => <li key={n} className="flex items-start gap-2"><Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />{n}</li>)}</ul>}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-6">
          {insights && <Insights list={insights} orgSlug={orgSlug} query={sp.toString()} />}
          {(insights ? [first, ...rest] : page.charts).map((c, i, all) => {
            // A lone half-width chart at the end takes the whole row
            const half = !WIDE.includes(c.id) && !THIRD.includes(c.id)
            const alone = half && i === all.length - 1 && (all.filter((x) => !WIDE.includes(x.id) && !THIRD.includes(x.id)).length + (insights ? 1 : 0)) % 2 === 1
            return <ChartCard key={c.id} chart={c} onPick={pickOf(c)} className={WIDE.includes(c.id) || alone ? "lg:col-span-6" : THIRD.includes(c.id) ? "lg:col-span-3 xl:col-span-2" : "lg:col-span-3"} />
          })}
        </div>
        {page.table && page.table.rows.length > 0 && <GroupTable table={page.table} onPick={options.departments.length > 1 ? (ref) => set({ department: ref }) : undefined} />}
      </div>
      {open && (
        <Panel side title={open === "loading" ? "Loading…" : "error" in open ? "List" : open.title} onClose={() => setOpen(null)}>
          {open === "loading" ? <p role="status" className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading the list…</p>
            : "error" in open ? <p role="alert" className="text-sm text-red-600">{open.error}</p>
            : open.rows.length === 0 ? <p className="text-sm text-muted">Nobody.</p> : (
              <>
                <p className="mb-3 text-sm text-muted">{open.rows.length + open.more} {open.rows.length + open.more === 1 ? "entry" : "entries"}</p>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {open.rows.map((r, i) => <li key={r.id + i}><Link href={`/${orgSlug}/people/${r.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-page"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{r.name}</span><span className="block truncate text-xs text-muted">{r.department}</span></span><span className="text-right text-xs text-muted">{r.detail}</span><ChevronRight className="h-4 w-4 flex-shrink-0 text-muted" aria-hidden /></Link></li>)}
                </ul>
                {open.more > 0 && <p className="mt-3 text-sm text-muted">And {open.more} more. Use the filters to see them.</p>}
              </>
            )}
        </Panel>
      )}
    </div>
  )
}

const TONE = { good: "text-emerald-800", bad: "text-red-700", none: "text-muted" }

function FigureCard({ figure: f, onOpen }: { figure: Figure; onOpen?: () => void }) {
  const c = change(f)
  const inner = (
    <>
      <span className="block text-sm font-medium leading-tight text-muted">{f.label}</span>
      {f.value === null ? <span className="mt-2 block text-[13px] leading-snug text-muted">{f.why ?? "No data"}</span> : (
        <>
          <span className="mt-2 block text-[28px] font-semibold leading-none tabular-nums text-ink">{show(f.value, f.unit)}</span>
          {c && <span className={cn("mt-1.5 flex items-center gap-1 text-xs font-medium", TONE[c.tone])}>{c.tone === "good" ? <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" aria-hidden /> : c.tone === "bad" ? (c.text.includes("more") || c.text.includes("higher") ? <ArrowUpRight className="h-3.5 w-3.5 flex-shrink-0" aria-hidden /> : <ArrowDownRight className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />) : null}{c.text}</span>}
          {f.note && <span className={cn("mt-1.5 flex items-center gap-1 text-xs", f.warn ? "font-medium text-amber-800" : "text-muted")}>{f.warn && <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />}{f.note}</span>}
        </>
      )}
    </>
  )
  const cls = cn("block h-full w-full rounded-2xl border bg-white p-4 text-left sm:p-5", f.warn ? "border-amber-200" : "border-line")
  return onOpen ? <button type="button" onClick={onOpen} title="See the people" className={cn(cls, "hover:border-brand-light")}>{inner}</button> : <div className={cls}>{inner}</div>
}

function Insights({ list, orgSlug, query }: { list: Insight[]; orgSlug: string; query: string }) {
  return (
    <section aria-label="Insights" className="flex h-[340px] flex-col rounded-2xl border border-line bg-white p-4 sm:p-5 lg:col-span-3">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Lightbulb className="h-4 w-4 text-brand" aria-hidden /> Insights</h2>
      {list.length === 0 ? <p className="flex flex-1 items-center justify-center text-sm text-muted">Nothing unusual in this period.</p> : (
        <ul className="mt-2 min-h-0 flex-1 divide-y divide-line overflow-y-auto [scrollbar-width:thin]">
          {list.map((i) => (
            <li key={i.text}>
              <Link href={`/${orgSlug}/analytics/${i.page}${query ? `?${query}` : ""}`} className="flex items-start gap-3 rounded-lg px-1 py-3 text-sm text-ink hover:bg-page">
                {i.level === "warning" ? <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" aria-label="Needs attention" /> : <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand" aria-label="For information" />}
                <span className="flex-1">{i.text}</span><ChevronRight className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function GroupTable({ table, onPick }: { table: Table; onPick?: (ref: string) => void }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white">
      <h2 className="border-b border-line px-5 py-3.5 text-[15px] font-semibold text-ink">{table.title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-ink">
          <thead><tr className="border-b border-line text-xs text-muted">{table.head.map((h, i) => <th key={h} scope="col" className={cn("whitespace-nowrap px-5 py-2.5 font-semibold", i ? "text-right" : "text-left")}>{h}</th>)}</tr></thead>
          <tbody>{table.rows.map((r, i) => <tr key={r.label + i} className="border-b border-line last:border-0"><th scope="row" className="px-5 py-2.5 text-left font-medium">{onPick && r.ref ? <button type="button" onClick={() => onPick(r.ref!)} title={`Show only ${r.label}`} className="text-left hover:text-brand hover:underline">{r.label}</button> : r.label}</th>{r.cells.map((c, j) => <td key={j} className="whitespace-nowrap px-5 py-2.5 text-right tabular-nums">{typeof c === "number" ? c.toLocaleString("en-IN") : c ?? "–"}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </section>
  )
}
