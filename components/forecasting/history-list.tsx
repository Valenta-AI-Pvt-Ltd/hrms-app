"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArrowRight, ChevronDown, Loader2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { AccuracyBadge } from "@/components/forecasting/parts"
import { METRICS, type Metric } from "@/lib/forecast/types"
import { moreHistory } from "@/server/actions/forecasting"
import type { HistoryPage, HistoryRow } from "@/server/forecasting/load"

/* Forecast history: one card per run, the groups down the side and what was forecast across.
   The first runs come with the page; more are fetched from the server only when asked for. */
export function HistoryList({ orgSlug, first, asked }: { orgSlug: string; first: HistoryPage; asked: { department?: string; metric?: string; status?: string } }) {
  const [rows, setRows] = useState(first.rows)
  const [left, setLeft] = useState(first.older)
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const runs = [...new Map(rows.map((r) => [r.run, rows.filter((x) => x.run === r.run)])).values()]
  const more = () => start(async () => {
    setError("")
    const next = await moreHistory(orgSlug, { ...asked, before: rows.at(-1)!.run })
    if ("error" in next) return setError(next.error)
    const seen = new Set(rows.map((r) => r.id))
    setRows([...rows, ...next.rows.filter((r) => !seen.has(r.id))])
    setLeft(next.older)
  })
  const total = runs.length + left
  return (
    <section aria-labelledby="history-head" className="space-y-3">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div><h2 id="history-head" className="text-base font-bold text-ink">Forecast history</h2><p className="mt-0.5 text-[13px] text-muted">Each run, newest first. Open a result to see that forecast as it was made.</p></div>
        <p className="text-[13px] text-muted">Showing {runs.length} of {total} {total === 1 ? "run" : "runs"}</p>
      </header>
      {runs.map((list) => <Run key={list[0].run} orgSlug={orgSlug} list={list} />)}
      <div aria-live="polite" className="flex flex-col items-center gap-2 pt-1">
        {left > 0 && (
          <button type="button" onClick={more} disabled={pending} className="inline-flex min-h-[42px] items-center gap-2 rounded-[10px] border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-60">
            {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <ChevronDown aria-hidden className="h-4 w-4" />}
            {pending ? "Loading…" : `Show older runs (${left} more)`}
          </button>
        )}
        {left === 0 && runs.length > new Set(first.rows.map((r) => r.run)).size && <p className="text-[13px] text-muted">That is every run.</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    </section>
  )
}

function Run({ orgSlug, list }: { orgSlug: string; list: HistoryRow[] }) {
  const show = useDisplay()
  const first = list[0]
  const metrics = (Object.keys(METRICS) as Metric[]).filter((m) => list.some((r) => r.metric === m))
  const groups = [...new Set(list.map((r) => r.scope))]
  const ready = list.filter((r) => r.status === "READY").length
  const cell = (scope: string, m: Metric) => list.find((r) => r.scope === scope && r.metric === m)
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-white">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[#f1f3f5] px-5 py-3.5">
        <h3 className="text-[15px] font-bold text-ink">{show.dateTime(first.madeOn)}</h3>
        <span className="rounded-full bg-page px-2.5 py-0.5 text-xs font-semibold text-[#374151]">{first.by}</span>
        <span className="text-[13px] text-muted sm:ml-auto">{ready} of {list.length} ready{list.length > ready ? `, ${list.length - ready} not possible` : ""}</span>
      </header>
      {/* Wide screens: a grid; phones: each group with its forecasts below */}
      <table className="hidden w-full table-fixed text-sm text-ink md:table"><caption className="sr-only">Forecasts made {show.dateTime(first.madeOn)}</caption>
        <thead><tr className="text-xs text-muted"><th scope="col" className="w-[18%] px-5 py-2.5 text-left font-semibold">Group</th>{metrics.map((m) => <th key={m} scope="col" className="px-3 py-2.5 text-left font-semibold">{METRICS[m].title}</th>)}</tr></thead>
        <tbody>{groups.map((g) => (
          <tr key={g} className="border-t border-[#f1f3f5] align-top">
            <th scope="row" className="px-5 py-3 text-left font-semibold">{g}</th>
            {metrics.map((m) => <td key={m} className="px-3 py-3"><Result orgSlug={orgSlug} r={cell(g, m)} /></td>)}
          </tr>
        ))}</tbody>
      </table>
      <ul className="divide-y divide-[#f1f3f5] md:hidden">{groups.map((g) => (
        <li key={g} className="px-5 py-3">
          <p className="text-sm font-bold text-ink">{g}</p>
          <dl className="mt-2 space-y-2.5">{metrics.map((m) => <div key={m} className="grid grid-cols-[7.5rem_1fr] gap-2 text-sm"><dt className="pt-1 text-[13px] text-muted">{METRICS[m].title}</dt><dd><Result orgSlug={orgSlug} r={cell(g, m)} /></dd></div>)}</dl>
        </li>
      ))}</ul>
    </article>
  )
}

/** One forecast in the grid: how good it was, until when, and how it was made; or why there is none */
function Result({ orgSlug, r }: { orgSlug: string; r: HistoryRow | undefined }) {
  const show = useDisplay()
  if (!r) return <span className="text-muted">–</span>
  if (r.status !== "READY") return (
    <div>
      <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">Not possible</span>
      {r.message && <p className="mt-1.5 text-xs leading-snug text-muted">{r.message}</p>}
    </div>
  )
  return (
    <Link href={`/${orgSlug}/forecasting/${r.metric}?id=${r.id}`} className="group block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30">
      <span className="flex flex-wrap items-center gap-2">{r.accuracy && <AccuracyBadge level={r.accuracy} short />}<ArrowRight aria-hidden className="h-3.5 w-3.5 text-muted opacity-0 transition-opacity group-hover:opacity-100" /></span>
      {r.until && <span className="mt-1.5 block text-xs font-semibold text-ink group-hover:text-brand">Until {show.day(r.until, { month: "short", year: "numeric" })}</span>}
      <span className="mt-0.5 block text-xs leading-snug text-muted">{r.method}</span>
      <span className="mt-0.5 block text-xs leading-snug text-muted">{r.seen ? `${r.inside} of ${r.seen} real values in the likely range` : "Real values not known yet"}</span>
    </Link>
  )
}
