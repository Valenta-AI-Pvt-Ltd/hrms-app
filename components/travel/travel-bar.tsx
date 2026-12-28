"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Download, ListFilter, Plus, Search } from "lucide-react"
import { mainBtn } from "@/components/it-assets/panel"
import { Chips, Days, FilterForm, wrongDates } from "@/components/hr-desk/filter-fields"
import { useAddress } from "@/components/hr-desk/use-address"
import { readTravelFilters, travelFiltersInUse, TRAVEL_PANEL, type TravelFilters, type TravelStatus } from "@/lib/travel"
import type { TravelPerson } from "@/server/travel"
import { RequestForm } from "./request-form"
import { ExpenseForm } from "./expense-form"
import { statusOptions } from "./status-tag"

const barBtn = "inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-page sm:flex-none"

type Links = { id: string; employeeId: string; label: string }[]

type Props = {
  orgSlug: string
  tab: "requests" | "expenses"
  filters: TravelFilters
  mayExport: boolean
  canAdd: boolean
  isHr: boolean
  choices: TravelPerson[]
  selfId: string | null
  links?: Links // approved requests an expense can be attached to
  currency?: string
}

export function TravelBar({ orgSlug, tab, filters, mayExport, canAdd, isHr, choices, selfId, links = [], currency = "INR" }: Props) {
  const { go, pending } = useAddress()
  const address = useSearchParams()
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState(filters.q)

  const typed = q.trim()
  useEffect(() => {
    if (typed === (new URLSearchParams(window.location.search).get("q") ?? "")) return
    const timer = setTimeout(() => go({ q: typed }), 350)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only typing starts a search
  }, [typed])

  const exported = new URLSearchParams(address)
  exported.set("orgSlug", orgSlug)
  exported.set("tab", tab)

  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-white p-2.5 sm:p-3" aria-busy={pending}>
      <label className="relative w-full sm:w-80">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          aria-label={tab === "requests" ? "Search by person, city or purpose" : "Search by person, place or purpose"}
          placeholder={tab === "requests" ? "Search person, city or purpose" : "Search person, place or purpose"}
          maxLength={100}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-10 w-full rounded-xl border border-line bg-page/60 pl-9 pr-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
      </label>
      <div className="flex w-full flex-wrap items-center gap-2.5 sm:ml-auto sm:w-auto">
        <button type="button" onClick={() => setOpen(true)} className={barBtn}>
          <ListFilter className="h-4 w-4" aria-hidden />
          Filters
          {travelFiltersInUse(filters) > 0 && <span className="rounded-full bg-brand px-1.5 text-xs leading-5 text-white"><span className="sr-only">in use: </span>{travelFiltersInUse(filters)}</span>}
        </button>
        {mayExport && (
          <a href={`/api/export/travel?${exported}`} download className={barBtn}>
            <Download className="h-4 w-4" aria-hidden />
            Export
          </a>
        )}
        {canAdd && (
          <button type="button" onClick={() => setAdding(true)} className={`${mainBtn} flex-1 gap-1.5 whitespace-nowrap sm:flex-none`}>
            <Plus className="h-4 w-4" aria-hidden />
            {tab === "requests" ? "New travel request" : "New travel expense"}
          </button>
        )}
      </div>

      {open && <TravelFilter tab={tab} filters={filters} onClose={() => setOpen(false)} onApply={(f) => { setOpen(false); go(f) }} />}
      {adding && tab === "requests" && <RequestForm orgSlug={orgSlug} choices={choices} isHr={isHr} selfId={selfId} editing={null} onClose={() => setAdding(false)} />}
      {adding && tab === "expenses" && <ExpenseForm orgSlug={orgSlug} choices={choices} isHr={isHr} selfId={selfId} links={links} currency={currency} editing={null} onClose={() => setAdding(false)} />}
    </div>
  )
}

function TravelFilter({ tab, filters, onClose, onApply }: { tab: "requests" | "expenses"; filters: TravelFilters; onClose: () => void; onApply: (f: Record<string, string>) => void }) {
  const [f, setF] = useState(filters)
  const put = (c: Partial<TravelFilters>) => setF((old) => ({ ...old, ...c }))

  function apply() {
    if (wrongDates(f.from, f.to)) return
    onApply(Object.fromEntries(TRAVEL_PANEL.map((k) => {
      const v = f[k]
      return [k, Array.isArray(v) ? v.join(",") : String(v).trim()]
    })))
  }

  return (
    <FilterForm title="Filter travel" onClose={onClose} onApply={apply} onClear={() => onApply(Object.fromEntries(TRAVEL_PANEL.map((k) => [k, ""])))}>
      <Chips label="Status" options={statusOptions(tab)} value={f.status} onChange={(v) => put({ status: v as TravelStatus[] })} />
      <Days label="Date" from={f.from} to={f.to} onFrom={(from) => put({ from })} onTo={(to) => put({ to })} />
    </FilterForm>
  )
}

export { readTravelFilters }
