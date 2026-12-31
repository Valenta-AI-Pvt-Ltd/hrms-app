"use client"

import { useEffect } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ArrowRight, CalendarRange, ChevronDown, Download, History, Info, RefreshCw } from "lucide-react"
import { headBtn, headMain, ModuleHead } from "@/components/analytics/module-head"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { startForecast } from "@/server/actions/forecasting"

const CHECK_EVERY = 4000

/** Title, whose forecast it is, the button to make new ones, and the tabs this person may open. */
export function ForecastHeader({ orgSlug, role, scope, tabs, canRun, active, failed, file, shownSince }: { orgSlug: string; role: string; scope: string; tabs: { id: string; label: string; off?: string }[]; canRun: boolean; active: boolean; failed: string | null; file: string | null; shownSince: string | null }) {
  const path = usePathname(), sp = useSearchParams(), router = useRouter()
  const { pending, message, run } = useRun()
  const base = `/${orgSlug}/forecasting`
  const department = sp.get("department")
  // While forecasts are being made, the page asks for them again until they are there
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => { if (!document.hidden) router.refresh() }, CHECK_EVERY)
    return () => clearInterval(t)
  }, [active, router])
  const keep = (href: string) => (department ? `${href}?department=${encodeURIComponent(department)}` : href)
  const history = tabs.some((t) => t.id === "history") && path !== `${base}/history`
  return (
    <div className="space-y-4">
      <ModuleHead
        title="Forecasting" role={role} scope={scope} label="Forecasting pages"
        actions={(file || history || canRun) && (
          <>
            {file && <a href={`/api/export/forecast?${new URLSearchParams({ orgSlug, id: file })}`} download className={headBtn}><Download aria-hidden /> Export</a>}
            {history && <Link href={keep(`${base}/history`)} className={headBtn}><History aria-hidden /> History</Link>}
            {canRun && <button type="button" disabled={pending || active} onClick={() => run(() => startForecast(orgSlug))} className={headMain}><RefreshCw aria-hidden className={active ? "animate-spin motion-reduce:animate-none" : ""} /> {active ? "Making forecasts…" : "Run forecast"}</button>}
          </>
        )}
        tabs={tabs.map((t) => { const href = t.id === "overview" ? base : `${base}/${t.id}`; return { href: keep(href), label: t.label, on: path === href, off: t.off } })}
      />
      <RunMessage message={message} onlyErrors={!active} />
      {active && <p role="status" className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#c9d6ea] bg-white px-4 py-3 text-sm text-ink"><RefreshCw className="h-4 w-4 flex-shrink-0 animate-spin text-brand motion-reduce:animate-none" aria-hidden /><span><b className="font-semibold">A new forecast is being made.</b> {shownSince ? `The one from ${shownSince} stays visible until then. ` : ""}This page updates by itself, and you can leave it.</span></p>}
      {failed && !active && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-800">The last run did not work. {failed} You see the forecasts from before.</p>}
      <p className="flex items-center gap-2.5 rounded-xl bg-brand-tint px-4 py-3 text-sm text-[#1e3a63]"><Info className="h-[18px] w-[18px] flex-shrink-0" aria-hidden /><span><b className="font-bold">Forecasts are estimates based on past data.</b> Do not use them alone to decide about people.</span></p>
    </div>
  )
}

/** A choice that is kept in the address, so a link or a reload shows the same. */
export function Choice({ label, name, value, options, first }: { label: string; name: string; value: string; options: { value: string; label: string; off?: boolean }[]; first?: string }) {
  const path = usePathname(), sp = useSearchParams(), router = useRouter()
  return (
    <label className="text-xs font-semibold text-muted">
      {label}
      <span className="relative mt-1 block w-fit max-w-full">
      <select value={value} onChange={(e) => {
        const next = new URLSearchParams(sp.toString())
        for (const k of ["id", "page"]) next.delete(k)
        if (e.target.value && e.target.value !== first) next.set(name, e.target.value); else next.delete(name)
        router.push(next.size ? `${path}?${next}` : path, { scroll: false })
      }} className="block h-10 max-w-full cursor-pointer appearance-none rounded-xl border border-gray-300 bg-white pl-3.5 pr-11 text-sm font-normal text-ink hover:border-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20">
        {options.map((o) => <option key={o.value} value={o.value} disabled={o.off}>{o.label}</option>)}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      </span>
    </label>
  )
}

/** A short choice as buttons side by side, kept in the address like Choice. */
export function Segments({ label, name, value, options, custom, note }: { label: string; name: string; value: string; options: { value: string; label: string; off?: boolean; hint?: string }[]; custom?: boolean; note?: string }) {
  const path = usePathname(), sp = useSearchParams(), router = useRouter()
  const pick = (v: string) => {
    const next = new URLSearchParams(sp.toString())
    for (const k of ["id", "page"]) next.delete(k)
    next.set(name, v)
    router.push(`${path}?${next}`, { scroll: false })
  }
  return (
    <div className="text-xs font-semibold text-muted">
      <span id={`seg-${name}`}>{label}</span>
      <div role="radiogroup" aria-labelledby={`seg-${name}`} className="mt-1 flex min-h-10 flex-wrap items-center gap-1 rounded-xl border border-gray-300 bg-white p-1">
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === value} disabled={o.off} title={o.hint} onClick={() => pick(o.value)}
            className={`h-8 rounded-lg px-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:text-gray-300 ${o.value === value ? "bg-brand text-white shadow-sm" : "text-[#374151] hover:bg-page"}`}>
            {o.label}
          </button>
        ))}
        {custom && <button type="button" role="radio" aria-checked={value === "custom"} onClick={() => pick("custom")}
          className={`h-8 rounded-lg px-3 text-sm font-semibold transition-colors ${value === "custom" ? "bg-brand text-white shadow-sm" : "text-[#374151] hover:bg-page"}`}>Custom range</button>}
      </div>
      {note && <p className="mt-1.5 text-xs font-normal text-muted">{note}</p>}
    </div>
  )
}

/** From and to inside the forecast, as one box, kept in the address. A start after the end moves the end along. */
export function RangePick({ options, from, to, length }: { options: { value: string; label: string }[]; from: string; to: string; length?: string }) {
  const path = usePathname(), sp = useSearchParams(), router = useRouter()
  const set = (f: string, t: string) => {
    const next = new URLSearchParams(sp.toString())
    next.set("ahead", "custom"); next.set("from", f); next.set("to", t < f ? f : t)
    router.push(`${path}?${next}`, { scroll: false })
  }
  const part = (label: string, value: string, change: (v: string) => void, list: { value: string; label: string }[]) => (
    <label className="relative flex h-full items-center gap-1.5 rounded-lg pl-2.5 pr-7 hover:bg-page focus-within:ring-2 focus-within:ring-brand/25">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      <select value={value} onChange={(e) => change(e.target.value)} className="h-full cursor-pointer appearance-none bg-transparent text-sm font-semibold text-ink focus:outline-none">{list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-muted" />
    </label>
  )
  return (
    <div className="text-xs font-semibold text-muted">
      <span>Range</span>
      <div className="mt-1 flex min-h-10 flex-wrap items-center gap-1 rounded-xl border border-brand/40 bg-white p-1 shadow-[0_0_0_3px_rgba(58,90,140,0.08)]">
        <CalendarRange aria-hidden className="ml-1.5 h-4 w-4 text-brand" />
        <span className="flex h-8 items-center">{part("From", from, (v) => set(v, to), options)}</span>
        <ArrowRight aria-hidden className="h-3.5 w-3.5 text-muted" />
        <span className="flex h-8 items-center">{part("To", to, (v) => set(from, v), options.filter((o) => o.value >= from))}</span>
        {length && <span className="mr-1 rounded-full bg-brand-tint px-2 py-0.5 text-xs font-semibold text-[#2e4a75]">{length}</span>}
      </div>
    </div>
  )
}
