"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Download, ListFilter } from "lucide-react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { PersonPicker, type Picked } from "@/components/it-assets/person-picker"
import { CATEGORIES, filtersInUse, NOT_SET, PANEL, PRIORITIES, RATINGS, STATUS, STATUSES, type RequestFilters, type With } from "@/lib/hr-desk"
import { SHOWING, type Showing } from "@/lib/it-assets"
import { cn } from "@/lib/utils"
import { useAddress } from "./use-address"

type Lists = { companies: string[]; departments: string[]; locations: string[]; manager: Picked; answeredBy: { id: string; name: string }[] }
type Props = { orgSlug: string; filters: RequestFilters; options: Showing[]; lists: Lists; mayExport: boolean; children?: React.ReactNode }

const barBtn = "inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page sm:flex-none"

/** The line above the figures: who is shown, the search, the filters, the export and the button of the page. */
export function RequestControls({ orgSlug, filters, options, lists, mayExport, children }: Props) {
  const { go, pending } = useAddress()
  const address = useSearchParams()
  const [panel, setPanel] = useState(false)
  const [q, setQ] = useState(filters.q)

  const typed = q.trim()
  useEffect(() => {
    if (typed === (new URLSearchParams(window.location.search).get("q") ?? "")) return
    const timer = setTimeout(() => go({ q: typed }), 350)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only typing starts a search
  }, [typed])

  const used = filtersInUse(filters)
  const exported = new URLSearchParams(address)
  exported.set("orgSlug", orgSlug)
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
      <input
        type="search"
        aria-label="Search request, name or ID"
        placeholder="Search request, name or ID"
        maxLength={100}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink placeholder:text-gray-400 sm:w-64"
      />
      <div className="flex w-full flex-wrap items-center gap-2.5 sm:ml-auto sm:w-auto">
        <button type="button" onClick={() => setPanel(true)} className={barBtn}>
          <ListFilter className="h-4 w-4" aria-hidden />
          Filters
          {used > 0 && (
            <span className="rounded-full bg-brand px-1.5 text-xs leading-5 text-white">
              <span className="sr-only">in use: </span>
              {used}
            </span>
          )}
        </button>
        {mayExport && (
          <a href={`/api/export/hr-requests?${exported}`} download className={barBtn}>
            <Download className="h-4 w-4" aria-hidden />
            Export
          </a>
        )}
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

const pill = (on: boolean) => cn("rounded-full border px-3.5 py-2 text-[13px]", on ? "border-ink bg-ink font-semibold text-white" : "border-gray-300 bg-white text-ink hover:border-brand/50")

/** Several answers can be chosen; none means all. */
function Chips({ label, options, value, onChange }: { label: string; options: readonly (readonly [string, string])[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold text-ink">{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map(([key, text]) => {
          const on = value.includes(key)
          return (
            <button key={key} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((v) => v !== key) : [...value, key])} className={pill(on)}>
              {text}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function Three({ label, yes, no, value, onChange }: { label: string; yes: string; no: string; value: With; onChange: (v: With) => void }) {
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold text-ink">{label}</legend>
      <div className="mt-1.5 inline-flex overflow-hidden rounded-lg border border-gray-300">
        {([["any", "Any"], ["yes", yes], ["no", no]] as const).map(([key, text]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={cn("px-3 py-2 text-[13px] font-semibold", value === key ? "bg-ink text-white" : "bg-white text-ink hover:bg-page")}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

const same = (list: readonly string[]) => list.map((x) => [x, x] as const)
const heading = "border-t border-line pt-4 text-[11px] font-semibold uppercase tracking-wider text-brand"
type TextKey = { [K in keyof RequestFilters]: string extends RequestFilters[K] ? K : never }[keyof RequestFilters]

function FilterPanel({ filters, lists, onClose, onApply }: { filters: RequestFilters; lists: Lists; onClose: () => void; onApply: (f: Record<string, string>) => void }) {
  const [f, setF] = useState(filters)
  const [manager, setManager] = useState<Picked>(lists.manager)
  const put = (c: Partial<RequestFilters>) => setF((old) => ({ ...old, ...c }))
  const on = (k: TextKey) => (e: { target: { value: string } }) => put({ [k]: e.target.value })
  const wrong = (from: string, to: string) => !!from && !!to && to < from
  const wrongDates = wrong(f.raisedFrom, f.raisedTo) || wrong(f.addedFrom, f.addedTo)

  const choice = (k: TextKey, label: string, every: string, list: readonly (readonly [string, string])[]) => (
    <Field label={label}>
      <select value={f[k]} onChange={on(k)} className={fieldCls}>
        <option value="">{every}</option>
        {list.map(([key, text]) => (
          <option key={key} value={key}>{text}</option>
        ))}
      </select>
    </Field>
  )
  const words = (k: TextKey, label: string, placeholder: string) => (
    <Field label={label}>
      <input value={f[k]} onChange={on(k)} maxLength={100} placeholder={placeholder} className={fieldCls} />
    </Field>
  )
  const days = (from: TextKey, to: TextKey, label: string) => (
    <fieldset>
      <legend className="text-[13px] font-semibold text-ink">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        <input type="date" aria-label={`${label}, from`} value={f[from]} onChange={on(from)} className={`${fieldCls} px-2`} />
        <input type="date" aria-label={`${label}, to`} value={f[to]} onChange={on(to)} className={`${fieldCls} px-2`} />
      </div>
      {wrong(f[from], f[to]) && <p role="alert" className="mt-1.5 text-sm text-red-600">To cannot be before From</p>}
    </fieldset>
  )

  return (
    <Panel side title="Filter support requests" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (wrongDates) return
          const all = { ...f, manager: manager?.id ?? "" }
          onApply(
            Object.fromEntries(
              PANEL.map((k) => {
                const v = all[k]
                return [k, Array.isArray(v) ? v.join(",") : v === "any" ? "" : v.trim()]
              })
            )
          )
        }}
      >
        <h3 className={heading}>People</h3>
        {words("employee", "Employee", "Name or employee ID")}
        <PersonPicker label="All reportees of" placeholder="Choose a manager" value={manager} onChange={setManager} />
        <div className="grid grid-cols-2 gap-2">
          {choice("company", "Company", "All companies", same(lists.companies))}
          {choice("location", "Location", "All locations", same(lists.locations))}
        </div>
        {choice("department", "Department", "All departments", same(lists.departments))}

        <h3 className={heading}>Columns</h3>
        {words("code", "Employee ID", "For example 1978")}
        {days("raisedFrom", "raisedTo", "Raised on")}
        {days("addedFrom", "addedTo", "Added time")}
        {words("description", "Description contains", "Words in the request")}
        <Chips label="HR category" options={same(CATEGORIES)} value={f.category} onChange={(category) => put({ category })} />
        <Chips label="Priority" options={same([...PRIORITIES, NOT_SET])} value={f.priority} onChange={(priority) => put({ priority })} />
        <Three label="Attachment" yes="With file" no="No file" value={f.file} onChange={(file) => put({ file })} />
        <Chips label="Support request status" options={STATUSES.map((s) => [s, STATUS[s]] as const)} value={f.status} onChange={(v) => put({ status: STATUSES.filter((s) => v.includes(s)) })} />
        {choice("by", "HR response by", "Anyone", lists.answeredBy.map((u) => [u.id, u.name] as const))}
        {words("resolution", "Resolution or comments contain", "Words in the HR response")}
        <Chips label="Experience rating" options={Object.entries(RATINGS)} value={f.rating} onChange={(rating) => put({ rating })} />
        <Three label="Proposed solution" yes="Given" no="Not given" value={f.solution} onChange={(solution) => put({ solution })} />

        <div className="sticky bottom-0 -mx-5 -mb-5 flex gap-2.5 border-t border-line bg-white px-5 py-4">
          <button type="submit" className={mainBtn}>Apply filters</button>
          <button type="button" className={plainBtn} onClick={() => onApply(Object.fromEntries(PANEL.map((k) => [k, ""])))}>Clear all</button>
        </div>
      </form>
    </Panel>
  )
}
