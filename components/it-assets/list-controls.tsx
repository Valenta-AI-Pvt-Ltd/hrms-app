"use client"

import { useEffect, useState, useTransition } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ListFilter } from "lucide-react"
import { EMPLOYEE_STATUS, filtersInUse, PANEL_FILTERS, SHOWING, type Filters, type Showing } from "@/lib/it-assets"
import type { FilterLists } from "@/server/it-assets"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "./panel"
import { PersonPicker, type Picked } from "./person-picker"

type Props = { filters: Filters; options: Showing[]; lists: FilterLists; open?: boolean; children?: React.ReactNode }

/** The line above the figures: who is shown, the search, the filters and the button of the page. */
export function ListControls({ filters, options, lists, open = false, children }: Props) {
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
    <div className="flex flex-wrap items-center gap-2.5" aria-busy={pending}>
      <label className="flex w-full items-center gap-2.5 text-[13px] font-semibold text-ink sm:w-auto">
        Showing
        <select value={filters.showing} onChange={(e) => go({ showing: e.target.value })} className="h-10 min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 text-sm font-normal text-ink sm:w-52 sm:flex-none">
          {options.map((s) => (
            <option key={s} value={s}>{SHOWING[s]}</option>
          ))}
        </select>
      </label>
      {open && <span className="rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand-dark">Open to everyone</span>}
      <input
        type="search"
        aria-label="Search name or ID"
        placeholder="Search name or ID"
        maxLength={100}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink placeholder:text-gray-400 sm:w-64"
      />
      <div className="flex w-full items-center gap-2.5 sm:ml-auto sm:w-auto">
        <button type="button" onClick={() => setPanel(true)} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page sm:flex-none">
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

function FilterPanel({ filters, lists, onClose, onApply }: { filters: Filters; lists: FilterLists; onClose: () => void; onApply: (f: Record<string, string>) => void }) {
  const [f, setF] = useState({ ...filters, status: filters.status as string })
  const [manager, setManager] = useState<Picked>(lists.manager)
  const set = (k: (typeof PANEL_FILTERS)[number]) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const wrongDates = !!f.from && !!f.to && f.to < f.from
  const choice = (k: "company" | "department" | "location", label: string, every: string, list: string[]) => (
    <Field label={label}>
      <select value={f[k]} onChange={set(k)} className={fieldCls}>
        <option value="">{every}</option>
        {list.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </Field>
  )

  return (
    <Panel side title="Filters" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (wrongDates) return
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
        }}
      >
        <Field label="Employee">
          <input value={f.employee} onChange={set("employee")} maxLength={100} placeholder="Type a name" className={fieldCls} />
        </Field>
        <PersonPicker label="All reportees of" placeholder="Choose a manager" value={manager} onChange={setManager} />
        <Field label="Employee status">
          <select value={f.status} onChange={set("status")} className={fieldCls}>
            {Object.entries(EMPLOYEE_STATUS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </Field>
        {choice("company", "Company", "All companies", lists.companies)}
        {choice("department", "Department", "All departments", lists.departments)}
        {choice("location", "Location", "All locations", lists.locations)}
        <fieldset>
          <legend className="text-[13px] font-semibold text-ink">Date range</legend>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" aria-label="From" value={f.from} onChange={set("from")} className={`${fieldCls} px-2`} />
            <input type="date" aria-label="To" value={f.to} onChange={set("to")} className={`${fieldCls} px-2`} />
          </div>
          {wrongDates && <p role="alert" className="mt-1.5 text-sm text-red-600">To cannot be before From</p>}
        </fieldset>
        <div className="flex gap-2.5 pt-1">
          <button type="submit" className={mainBtn}>Apply</button>
          <button type="button" className={plainBtn} onClick={() => onApply(Object.fromEntries(PANEL_FILTERS.map((k) => [k, ""])))}>Reset</button>
        </div>
      </form>
    </Panel>
  )
}
