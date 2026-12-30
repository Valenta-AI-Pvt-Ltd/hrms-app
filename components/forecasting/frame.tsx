"use client"

import { useEffect } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ChartSpline, Download, Info, RefreshCw } from "lucide-react"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { RoleBadge } from "@/components/analytics/role-badge"
import { cn } from "@/lib/utils"
import { startForecast } from "@/server/actions/forecasting"

const CHECK_EVERY = 4000

/** Title, whose forecast it is, the button to make new ones, and the tabs this person may open. */
export function ForecastHeader({ orgSlug, role, title, scope, tabs, canRun, active, failed, file }: { orgSlug: string; role: string; title: string; scope: string; tabs: { id: string; label: string }[]; canRun: boolean; active: boolean; failed: string | null; file: string | null }) {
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
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white"><ChartSpline className="h-6 w-6" /></span>
          <div className="min-w-0"><p className="text-[13px] text-muted">Forecasting</p><div className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{title}</h1><RoleBadge role={role} /></div><p className="mt-0.5 text-[13px] text-muted">{scope}</p></div>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {file && <a href={`/api/export/forecast?${new URLSearchParams({ orgSlug, id: file })}`} download className={plainBtn}><Download aria-hidden /> Export CSV</a>}
          {canRun && <button type="button" disabled={pending || active} onClick={() => run(() => startForecast(orgSlug))} className={mainBtn}><RefreshCw aria-hidden className={active ? "animate-spin motion-reduce:animate-none" : ""} /> {active ? "Making forecasts…" : "Run forecast"}</button>}
        </div>
      </div>
      <RunMessage message={message} onlyErrors={!active} />
      {active && <p role="status" className="rounded-xl bg-brand/5 px-4 py-2.5 text-sm text-ink">New forecasts are being made. This page updates by itself, and you can leave it.</p>}
      {failed && !active && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-800">The last run did not work. {failed} You see the forecasts from before.</p>}
      <p className="flex items-start gap-2.5 rounded-xl bg-brand-tint px-4 py-3 text-sm text-ink"><Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand" aria-hidden /><span><b className="font-semibold">Forecasts are estimates based on past data.</b> Do not use them alone to decide about people.</span></p>
      <nav aria-label="Forecasting pages" className="-mx-4 overflow-x-auto border-b border-line px-4 [scrollbar-width:none] print:hidden sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-1">
          {tabs.map((t) => {
            const href = t.id === "overview" ? base : `${base}/${t.id}`, on = path === href
            return <li key={t.id}><Link href={department ? `${href}?department=${encodeURIComponent(department)}` : href} aria-current={on ? "page" : undefined} className={cn("-mb-px inline-flex h-11 items-center border-b-2 px-3.5 text-sm", on ? "border-brand font-semibold text-ink" : "border-transparent font-medium text-muted hover:text-ink")}>{t.label}</Link></li>
          })}
        </ul>
      </nav>
    </div>
  )
}

/** A choice that is kept in the address, so a link or a reload shows the same. */
export function Choice({ label, name, value, options, first }: { label: string; name: string; value: string; options: { value: string; label: string; off?: boolean }[]; first?: string }) {
  const path = usePathname(), sp = useSearchParams(), router = useRouter()
  return (
    <label className="text-xs font-semibold text-muted">
      {label}
      <select value={value} onChange={(e) => {
        const next = new URLSearchParams(sp.toString())
        for (const k of ["id", "page"]) next.delete(k)
        if (e.target.value && e.target.value !== first) next.set(name, e.target.value); else next.delete(name)
        router.push(next.size ? `${path}?${next}` : path, { scroll: false })
      }} className="mt-1 block h-10 max-w-full rounded-xl border border-gray-300 bg-white px-3 text-sm font-normal text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20">
        {options.map((o) => <option key={o.value} value={o.value} disabled={o.off}>{o.label}</option>)}
      </select>
    </label>
  )
}
