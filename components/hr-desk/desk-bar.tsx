"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Download, ListFilter, Search, Users } from "lucide-react"
import { SHOWING, type Showing } from "@/lib/it-assets"
import { cn } from "@/lib/utils"
import { useAddress } from "./use-address"

const barBtn = "inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-white px-4 text-[13px] font-semibold text-ink hover:border-brand hover:text-brand sm:flex-none"

type BarProps = {
  orgSlug: string
  showing: Showing
  options: Showing[]
  q: string
  search: string // what can be searched
  filtersInUse: number
  exportPath: string | null // null: this person may not export
  /** The filter panel; `apply` puts the choices in the address and closes it. */
  panel: (apply: (f: Record<string, string>) => void, close: () => void) => React.ReactNode
  children?: React.ReactNode
}

/** The line above the figures of an HR desk page: who is shown, the search, the filters, the export and the button of the page. */
export function DeskBar({ orgSlug, showing, options, q: saved, search, filtersInUse, exportPath, panel, children }: BarProps) {
  const { go, pending } = useAddress()
  const address = useSearchParams()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState(saved)

  const typed = q.trim()
  useEffect(() => {
    if (typed === (new URLSearchParams(window.location.search).get("q") ?? "")) return
    const timer = setTimeout(() => go({ q: typed }), 350)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only typing starts a search
  }, [typed])

  const exported = new URLSearchParams(address)
  exported.set("orgSlug", orgSlug)
  const close = () => setOpen(false)
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-white p-2.5 sm:p-3" aria-busy={pending}>
      <label className="relative flex w-full items-center sm:w-auto">
        <span className="sr-only">Showing</span>
        <Users className="pointer-events-none absolute left-3 h-4 w-4 text-muted" aria-hidden />
        <select value={showing} onChange={(e) => go({ showing: e.target.value })} className="h-9 w-full min-w-0 rounded-full border border-line bg-page/60 pl-9 pr-3 text-[13px] font-medium text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 sm:w-56">
          {options.map((s) => (
            <option key={s} value={s}>{SHOWING[s]}</option>
          ))}
        </select>
      </label>
      <label className="relative w-full sm:w-72">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          aria-label={search}
          placeholder={search}
          maxLength={100}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-9 w-full rounded-full border border-line bg-page/60 pl-9 pr-3 text-[13px] text-ink placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
      </label>
      <div className="flex w-full flex-wrap items-center gap-2.5 sm:ml-auto sm:w-auto">
        <button type="button" onClick={() => setOpen(true)} className={barBtn}>
          <ListFilter className="h-4 w-4" aria-hidden />
          Filters
          {filtersInUse > 0 && (
            <span className="rounded-full bg-brand px-1.5 text-xs leading-5 text-white">
              <span className="sr-only">in use: </span>
              {filtersInUse}
            </span>
          )}
        </button>
        {exportPath && (
          <a href={`${exportPath}?${exported}`} download className={barBtn}>
            <Download className="h-4 w-4" aria-hidden />
            Export
          </a>
        )}
        {children}
      </div>
      {open &&
        panel((f) => {
          close()
          go(f)
        }, close)}
    </div>
  )
}

/** The buttons above a list, each with its number. */
export function CountButtons<K extends string>({ label, name, options, value, counts }: { label: string; name: string; options: readonly (readonly [K, string])[]; value: string | null; counts: Record<K | "all", number> }) {
  const { go } = useAddress()
  const all = [["all", "All"], ...options] as const
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px]" role="group" aria-label={label}>
      <span className="font-semibold text-ink" aria-hidden>{label}</span>
      {all.map(([key, text]) => {
        const on = value === key
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() => go({ [name]: key === "all" ? "" : key })}
            className={cn("inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold", on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-brand-light")}
          >
            {text} <span className={cn("rounded-full px-1.5 text-xs tabular-nums", on ? "bg-white/15 text-white" : "bg-page text-muted")}>{counts[key]}</span>
          </button>
        )
      })}
    </div>
  )
}

/** The line under a list: which rows are shown, how many on a page, and the next ones. */
export function Pager({ page, pages, size, sizes, shown, total, one, many, hint }: { page: number; pages: number; size: number; sizes: readonly number[]; shown: number; total: number; one: string; many: string; hint: string }) {
  const { go } = useAddress()
  const first = (page - 1) * size + 1
  const step = "h-9 w-9 rounded-lg border border-gray-300 text-ink disabled:opacity-40"
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px] text-muted">
      <p>
        Showing {first}–{first + shown - 1} of {total} {total === 1 ? one : many} · {hint}
      </p>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2">
          Rows per page
          <select value={size} onChange={(e) => go({ size: e.target.value })} className="h-9 rounded-lg border border-gray-300 bg-white px-2 text-ink">
            {sizes.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => go({ page: String(page - 1) })} className={step}>‹</button>
        <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => go({ page: String(page + 1) })} className={step}>›</button>
      </div>
    </div>
  )
}
