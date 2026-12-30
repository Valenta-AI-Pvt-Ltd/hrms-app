"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, ChevronRight, Info, Lightbulb, Loader2 } from "lucide-react"
import { ChartCard } from "@/components/analytics/chart-card"
import { FilterBar } from "@/components/analytics/filter-bar"
import { Panel } from "@/components/it-assets/panel"
import type { Insight } from "@/lib/analytics/insights"
import type { Filters } from "@/lib/analytics/period"
import { change, show, type Behind, type Chart, type Figure, type Table, type Tone } from "@/lib/analytics/view"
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
  const filtered = Object.values(filters).some(Boolean)
  const clear = filtered ? () => set({ department: "", location: "", type: "", manager: "" }) : undefined

  return (
    <div className="space-y-5">
      <FilterBar key={`${period.preset}${period.from}${period.to}`} preset={period.preset} from={period.from} to={period.to} today={today} filters={filters} options={options} pending={pending} onSet={set} />
      <div aria-busy={pending} className={cn("space-y-5 transition-opacity", pending && "opacity-50")}>
        {missing && (
          <section className="flex items-start gap-4 rounded-2xl border border-line bg-white p-5">
            <span aria-hidden className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-[#2e4a75]"><Info className="h-5 w-5" /></span>
            <div><h2 className="text-[15px] font-bold text-ink">{missing.title}</h2><p className="mt-1 max-w-3xl text-sm leading-relaxed text-[#374151]">{missing.text}</p></div>
          </section>
        )}
        <section aria-label="Key figures" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{page.figures.map((f) => <FigureCard key={f.id} figure={f} onOpen={f.behind && f.value ? () => void behind(f.behind!) : undefined} />)}</section>
        {insights && <Insights list={insights} orgSlug={orgSlug} query={sp.toString()} />}
        <div className="grid grid-flow-row-dense grid-cols-1 gap-4 lg:grid-cols-6">
          {page.charts.map((c, i, all) => {
            // A lone half-width chart at the end takes the whole row
            const half = !WIDE.includes(c.id) && !THIRD.includes(c.id)
            const alone = half && i === all.length - 1 && all.filter((x) => !WIDE.includes(x.id) && !THIRD.includes(x.id)).length % 2 === 1
            return <ChartCard key={c.id} chart={c} onPick={pickOf(c)} onClear={clear} className={WIDE.includes(c.id) || alone ? "lg:col-span-6" : THIRD.includes(c.id) ? "lg:col-span-3 xl:col-span-2" : "lg:col-span-3"} />
          })}
        </div>
        {page.more?.map((t) => <GroupTable key={t.title} table={t} orgSlug={orgSlug} />)}
        {page.table && page.table.rows.length > 0 && <GroupTable table={page.table} orgSlug={orgSlug} onPick={options.departments.length > 1 ? (ref) => set({ department: ref }) : undefined} />}
        {page.notes.length > 0 && <ul className="space-y-1 text-[13px] leading-relaxed text-muted">{page.notes.map((n) => <li key={n} className="flex items-start gap-2"><Info className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />{n}</li>)}</ul>}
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

const TONE = { good: "text-[#006045]", bad: "text-[#b42318]", none: "text-muted" }

function FigureCard({ figure: f, onOpen }: { figure: Figure; onOpen?: () => void }) {
  const c = change(f)
  const inner = (
    <>
      <span className="block text-[13px] font-semibold leading-tight text-muted">{f.label}</span>
      {f.value === null ? <span className="mt-2 block text-[13px] leading-snug text-muted">{f.why ?? "No data"}</span> : (
        <>
          <span className="mt-1.5 block text-[30px] font-bold leading-tight tracking-tight tabular-nums text-ink">{show(f.value, f.unit)}</span>
          {c && <span title={c.text.replace(/\bpts?\b/, (p) => (p === "pt" ? "point" : "points"))} className={cn("mt-1 flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[13px]", TONE[c.tone])}>{c.tone === "good" ? <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" aria-hidden /> : c.tone === "bad" ? (c.text.includes("more") || c.text.includes("higher") ? <ArrowUpRight className="h-3.5 w-3.5 flex-shrink-0" aria-hidden /> : <ArrowDownRight className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />) : null}<span className="truncate">{c.text}</span></span>}
          {f.note && <span className={cn("mt-1 flex items-center gap-1.5 text-[13px]", f.warn ? "text-[#92400e]" : "text-muted")}>{f.warn && <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />}{f.note}</span>}
        </>
      )}
    </>
  )
  const cls = cn("flex h-full min-h-[118px] w-full flex-col items-stretch justify-start rounded-2xl border bg-white px-4 py-4 text-left sm:px-5 sm:py-[18px]", f.warn ? "border-amber-200" : "border-line")
  return onOpen ? <button type="button" onClick={onOpen} title="See the people" className={cn(cls, "hover:border-brand-light")}>{inner}</button> : <div className={cls}>{inner}</div>
}

const PAGE_NAME = { workforce: "Open Workforce", attendance: "Open Attendance", leave: "Open Leave" } as const

/** What stands out, in words, each with the page that explains it. */
function Insights({ list, orgSlug, query }: { list: Insight[]; orgSlug: string; query: string }) {
  return (
    <section aria-label="What stands out" className="space-y-3 rounded-2xl border border-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><Lightbulb className="h-[18px] w-[18px] text-brand" aria-hidden /><h2 className="text-base font-bold text-ink">What stands out</h2><span className="text-xs text-muted">Written from the figures on this page</span></div>
      {list.length === 0 ? <p className="rounded-xl bg-[#f8fafb] px-3.5 py-3 text-sm text-muted">Nothing unusual in this period.</p> : (
        <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {list.map((i) => (
            <li key={i.text} className={cn("flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm leading-relaxed text-[#1f2937]", i.level === "warning" ? "bg-[#fffaf3]" : "bg-[#f8fafb]")}>
              <span aria-label={i.level === "warning" ? "Needs attention" : "For information"} role="img" className={cn("mt-1.5 h-2 w-2 flex-none rounded-full", i.level === "warning" ? "bg-amber-600" : "bg-[#3a6fb5]")} />
              <span className="flex-1">{i.text} <Link href={`/${orgSlug}/analytics/${i.page}${query ? `?${query}` : ""}`} className="whitespace-nowrap font-semibold text-[#2e4a75] underline underline-offset-[3px] hover:text-brand">{PAGE_NAME[i.page]}</Link></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const BADGE: Record<Tone, string> = { good: "bg-[#e7f6ee] text-[#006045]", bad: "bg-[#fdecea] text-[#b42318]", warn: "bg-[#fdf1e3] text-[#7a3b06]", info: "bg-brand-tint text-[#2e4a75]", none: "bg-[#f1f3f5] text-[#374151]" }

function GroupTable({ table, orgSlug, onPick }: { table: Table; orgSlug: string; onPick?: (ref: string) => void }) {
  // Numbers line up on the right, words on the left
  const numeric = table.head.map((_, i) => i > 0 && table.rows.every((r) => typeof r.cells[i - 1] === "number" || r.cells[i - 1] === null || /^[\d.,]+%?$/.test(String(r.cells[i - 1]))))
  const last = table.head.length - 2
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white">
      <header className="flex flex-wrap items-end justify-between gap-3 px-5 pb-2.5 pt-[18px]">
        <div><h2 className="text-base font-bold text-ink">{table.title}</h2>{table.sub && <p className="mt-0.5 text-[13px] text-muted">{table.sub}</p>}</div>
        {table.action && <Link href={`/${orgSlug}${table.action.href}`} className="text-[13px] font-semibold text-[#2e4a75] underline underline-offset-[3px] hover:text-brand">{table.action.label}</Link>}
      </header>
      {table.rows.length === 0 ? <p className="px-5 pb-5 text-sm text-muted">Nobody right now.</p> : (
        <div className="overflow-x-auto px-2 pb-2">
          <table className="w-full text-sm text-ink">
            <thead><tr className="border-b border-line text-xs text-muted">{table.head.map((h, i) => <th key={h} scope="col" className={cn("whitespace-nowrap px-3 py-2.5 font-semibold", numeric[i] ? "text-right" : "text-left")}>{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => (
              <tr key={r.label + i} className="border-b border-[#f1f3f5] last:border-0">
                <th scope="row" className="px-3 py-3 text-left font-semibold">{onPick && r.ref ? <button type="button" onClick={() => onPick(r.ref!)} title={`Show only ${r.label}`} className="text-left hover:text-brand hover:underline">{r.label}</button> : r.label}</th>
                {r.cells.map((c, j) => <td key={j} className={cn("px-3 py-3", numeric[j + 1] ? "whitespace-nowrap text-right tabular-nums" : "text-left")}>{r.tone && j === last ? (r.tone === "bad" ? <span className="font-semibold text-[#b42318]">{c}</span> : <span className={cn("inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", BADGE[r.tone])}>{c}</span>) : typeof c === "number" ? c.toLocaleString("en-IN") : c ?? "–"}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
