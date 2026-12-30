"use client"

import { useState } from "react"
import { ChevronDown, Loader2, SlidersHorizontal } from "lucide-react"
import { PRESETS, YEARS_BACK, type Filters } from "@/lib/analytics/period"
import type { FilterOptions } from "@/server/analytics/scope"
import { cn } from "@/lib/utils"

const pill = "h-10 w-full appearance-none rounded-full border border-line bg-white pl-4 pr-9 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 sm:w-auto sm:max-w-56"
export type Set = (change: Record<string, string>) => void

function Pick({ label, value, all, options, onChange }: { label: string; value: string; all?: string; options: { id: string; name: string }[]; onChange: (v: string) => void }) {
  return (
    <label className="relative block min-w-0">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(pill, value && all && "border-brand font-medium")}>
        {all && <option value="">{all}</option>}
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
    </label>
  )
}

export function FilterBar({ preset, from, to, today, filters, options, pending, onSet }: { preset: string; from: string; to: string; today: string; filters: Filters; options: FilterOptions; pending: boolean; onSet: Set }) {
  const [own, setOwn] = useState(preset === "own")
  const [open, setOpen] = useState(false) // on phones
  const [dates, setDates] = useState({ from, to })
  const active = Object.values(filters).filter(Boolean).length
  const wrong = !dates.from || !dates.to || dates.from > dates.to || dates.to > today || Date.parse(dates.to) - Date.parse(dates.from) > 365 * 86_400_000
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Pick label="Period" value={own ? "own" : preset} options={Object.entries(PRESETS).map(([id, name]) => ({ id, name }))} onChange={(v) => { setOwn(v === "own"); if (v !== "own") onSet({ period: v, from: "", to: "", month: v === "m" ? today.slice(0, 7) : "", year: v === "y" ? today.slice(0, 4) : "" }) }} />
        {!own && (preset === "m" || preset === "y") && <MonthYear month={preset === "m" ? from.slice(0, 7) : null} year={from.slice(0, 4)} today={today} onSet={onSet} />}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex h-10 flex-shrink-0 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-medium text-ink sm:hidden"><SlidersHorizontal className="h-4 w-4" aria-hidden /> Filters{active > 0 && ` (${active})`}</button>
        <div className={cn("hidden flex-wrap gap-2 sm:flex")}><Groups filters={filters} options={options} onSet={onSet} /></div>
        {active > 0 && <button type="button" onClick={() => onSet({ department: "", location: "", type: "", manager: "" })} className="hidden whitespace-nowrap px-2 text-sm font-semibold text-brand hover:text-brand-dark sm:block">Clear filters</button>}
        {pending && <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-brand" aria-label="Updating" />}
      </div>
      {open && <div className="grid grid-cols-2 gap-2 sm:hidden"><Groups filters={filters} options={options} onSet={onSet} />{active > 0 && <button type="button" onClick={() => onSet({ department: "", location: "", type: "", manager: "" })} className="h-10 text-sm font-semibold text-brand">Clear filters</button>}</div>}
      {own && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); onSet({ period: "own", ...dates }) }}>
          {(["from", "to"] as const).map((k) => <label key={k} className="text-xs font-medium text-muted">{k === "from" ? "From" : "To"}<input type="date" required max={today} value={dates[k]} onChange={(e) => setDates({ ...dates, [k]: e.target.value })} className="mt-1 block h-10 rounded-xl border bg-white px-3 text-sm text-ink" /></label>)}
          <button type="submit" disabled={wrong} className="h-10 rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Show</button>
          {wrong && <p className="basis-full text-xs text-muted">Choose up to one year, not after today.</p>}
        </form>
      )}
    </div>
  )
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

/** The month and year of the "A month" and "A year" periods. Months after this one cannot be picked. */
function MonthYear({ month, year, today, onSet }: { month: string | null; year: string; today: string; onSet: Set }) {
  const [ty, tm] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))]
  const years = Array.from({ length: YEARS_BACK + 1 }, (_, i) => ty - i).map((y) => ({ id: String(y), name: String(y) }))
  if (month === null) return <Pick label="Year" value={year} options={years} onChange={(v) => onSet({ period: "y", year: v })} />
  const m = Number(month.slice(5, 7))
  const months = MONTHS.map((name, i) => ({ id: String(i + 1).padStart(2, "0"), name })).filter((_, i) => Number(year) < ty || i + 1 <= tm)
  return (
    <>
      <Pick label="Month" value={String(m).padStart(2, "0")} options={months} onChange={(v) => onSet({ period: "m", month: `${year}-${v}` })} />
      <Pick label="Year" value={year} options={years} onChange={(v) => onSet({ period: "m", month: `${v}-${String(Number(v) === ty && m > tm ? tm : m).padStart(2, "0")}` })} />
    </>
  )
}

function Groups({ filters, options, onSet }: { filters: Filters; options: FilterOptions; onSet: Set }) {
  return (
    <>
      {options.departments.length > 1 && <Pick label="Department" value={filters.department} all="All departments" options={options.departments} onChange={(v) => onSet({ department: v })} />}
      {options.locations.length > 1 && <Pick label="Location" value={filters.location} all="All locations" options={options.locations} onChange={(v) => onSet({ location: v })} />}
      {options.types.length > 1 && <Pick label="Employment type" value={filters.type} all="All types" options={options.types} onChange={(v) => onSet({ type: v })} />}
      {options.managers.length > 1 && <Pick label="Reporting manager" value={filters.manager} all="All managers" options={options.managers} onChange={(v) => onSet({ manager: v })} />}
    </>
  )
}
