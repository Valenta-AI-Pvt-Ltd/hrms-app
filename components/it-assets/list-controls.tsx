"use client"

import { useEffect, useState, useTransition } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ListFilter, Search, Users } from "lucide-react"
import { EMPLOYEE_STATUS, filtersInUse, PANEL_FILTERS, SHOWING, type Filters, type Showing } from "@/lib/it-assets"
import type { FilterLists } from "@/server/it-assets"
import { Days, filterHeading, FilterForm, PeopleFields, wrongDates } from "@/components/hr-desk/filter-fields"
import { cn } from "@/lib/utils"
import type { Picked } from "./person-picker"

type Props = { filters: Filters; options: Showing[]; lists: FilterLists; open?: boolean; title?: string; children?: React.ReactNode }

/** The line above the figures: who is shown, the search, the filters and the button of the page. */
export function ListControls({ filters, options, lists, open = false, title = "Filters", children }: Props) {
  const router = useRouter()
  const path = usePathname()
  const [pending, start] = useTransition()
  const [panel, setPanel] = useState(false)
  const [q, setQ] = useState(filters.q)

  // The choices live in the address, so a list can be shared and survives a reload
  function go(changes: Record<string, string>) {
    const next = new URLSearchParams(window.location.search)
    next.delete("show")
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    start(() => router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false }))
  }

  const typed = q.trim()
  useEffect(() => {
    if (typed === (new URLSearchParams(window.location.search).get("q") ?? "")) return
    const timer = setTimeout(() => go({ q: typed }), 350)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only typing starts a search
  }, [typed])

  const used = filtersInUse(filters)
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-white p-2.5 sm:p-3" aria-busy={pending}>
      <label className="relative flex w-full items-center sm:w-auto">
        <span className="sr-only">Showing</span>
        <Users className="pointer-events-none absolute left-3 h-4 w-4 text-muted" aria-hidden />
        <select value={filters.showing} onChange={(e) => go({ showing: e.target.value })} className="h-10 w-full min-w-0 rounded-xl border border-line bg-page/60 pl-9 pr-3 text-sm font-medium text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 sm:w-56">
          {options.map((s) => (
            <option key={s} value={s}>{SHOWING[s]}</option>
          ))}
        </select>
      </label>
      {open && <span className="rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand-dark">Open to everyone</span>}
      <label className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
      <input
        type="search"
        aria-label="Search name or ID"
        placeholder="Search name or ID"
        maxLength={100}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="h-10 w-full rounded-xl border border-line bg-page/60 pl-9 pr-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20"
      />
      </label>
      <div className="flex w-full items-center gap-2.5 sm:ml-auto sm:w-auto">
        <button type="button" onClick={() => setPanel(true)} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-page sm:flex-none">
          <ListFilter className="h-4 w-4" aria-hidden />
          Filters
          {used > 0 && (
            <span className="rounded-full bg-brand px-1.5 text-xs leading-5 text-white">
              <span className="sr-only">in use: </span>
              {used}
            </span>
          )}
        </button>
        {children}
      </div>
      {panel && (
        <FilterPanel
          title={title}
          filters={filters}
          lists={lists}
          onClose={() => setPanel(false)}
          onApply={(f) => {
            setPanel(false)
            go(f)
          }}
        />
      )}
    </div>
  )
}

function FilterPanel({ title, filters, lists, onClose, onApply }: { title: string; filters: Filters; lists: FilterLists; onClose: () => void; onApply: (f: Record<string, string>) => void }) {
  const [f, setF] = useState({ ...filters, status: filters.status as string })
  const [manager, setManager] = useState<Picked>(lists.manager)
  const put = (c: Partial<typeof f>) => setF((old) => ({ ...old, ...c }))

  function apply() {
    if (wrongDates(f.from, f.to)) return
    onApply({
      employee: f.employee.trim(),
      manager: manager?.id ?? "",
      status: f.status === "active" ? "" : f.status,
      company: f.company,
      department: f.department,
      location: f.location,
      from: f.from,
      to: f.to,
    })
  }

  return (
    <FilterForm title={title} onClose={onClose} onApply={apply} onClear={() => onApply(Object.fromEntries(PANEL_FILTERS.map((k) => [k, ""])))}>
      <p className="-mt-3 text-[13px] text-muted">Narrow the list by person, place and date</p>
      <PeopleFields f={f} put={put} lists={lists} manager={manager} onManager={setManager} />
      <div role="group" aria-label="Employee status">
        <p aria-hidden className="text-[13px] font-semibold text-ink">Employee status</p>
        <div className="mt-1.5 inline-flex gap-1 rounded-xl bg-page p-1">
          {Object.entries(EMPLOYEE_STATUS).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={f.status === k} onClick={() => put({ status: k })} className={cn("h-8 rounded-lg px-3 text-[13px] font-semibold transition", f.status === k ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink")}>
              {label.replace(" employees", "")}
            </button>
          ))}
        </div>
      </div>
      <h3 className={filterHeading}>Dates</h3>
      <Days label="Date range" from={f.from} to={f.to} onFrom={(from) => put({ from })} onTo={(to) => put({ to })} />
    </FilterForm>
  )
}
