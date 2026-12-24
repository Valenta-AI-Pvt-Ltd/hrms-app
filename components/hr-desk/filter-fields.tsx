"use client"

import { Check, RotateCcw, SlidersHorizontal } from "lucide-react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { PersonPicker, type Picked } from "@/components/it-assets/person-picker"
import type { With } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"

/* The parts of the filter panels of the HR desk. */

export type PeopleLists = { companies: string[]; departments: string[]; locations: string[]; manager: Picked }
type Choices = readonly (readonly [string, string])[]
export const same = (list: readonly string[]) => list.map((x) => [x, x] as const)
export const wrongDates = (from: string, to: string) => !!from && !!to && to < from
export const filterHeading = "flex items-center gap-2 border-t border-line pt-5 text-xs font-semibold uppercase tracking-wide text-ink before:h-3.5 before:w-1 before:rounded-full before:bg-brand before:content-['']"

export function FilterForm({ title, onClose, onApply, onClear, children }: { title: string; onClose: () => void; onApply: () => void; onClear: () => void; children: React.ReactNode }) {
  return (
    <Panel side title={title} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          onApply()
        }}
      >
        {children}
        <div className="mt-2 flex gap-2.5 border-t border-line pt-4">
          <button type="submit" className={cn(mainBtn, "flex-1 gap-2")}><SlidersHorizontal className="h-4 w-4" aria-hidden /> Apply filters</button>
          <button type="button" className={plainBtn} onClick={onClear}><RotateCcw className="h-4 w-4" aria-hidden /> Clear all</button>
        </div>
      </form>
    </Panel>
  )
}

export function Words({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={100} placeholder={placeholder} className={fieldCls} />
    </Field>
  )
}

export function Choice({ label, every, options, value, onChange }: { label: string; every: string; options: Choices; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={fieldCls}>
        <option value="">{every}</option>
        {options.map(([key, text]) => (
          <option key={key} value={key}>{text}</option>
        ))}
      </select>
    </Field>
  )
}

export function Days({ label, from, to, onFrom, onTo }: { label: string; from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold text-ink">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        <input type="date" aria-label={`${label}, from`} value={from} onChange={(e) => onFrom(e.target.value)} className={`${fieldCls} px-2`} />
        <input type="date" aria-label={`${label}, to`} value={to} onChange={(e) => onTo(e.target.value)} className={`${fieldCls} px-2`} />
      </div>
      {wrongDates(from, to) && <p role="alert" className="mt-1.5 text-sm text-red-600">To cannot be before From</p>}
    </fieldset>
  )
}

/** Several answers can be chosen; none means all. */
export function Chips({ label, options, value, onChange }: { label: string; options: Choices; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold text-ink">{label}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(([key, text]) => {
          const on = value.includes(key)
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== key) : [...value, key])}
              className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition", on ? "border-brand bg-brand-tint font-semibold text-brand-dark" : "border-line bg-white text-ink hover:border-brand-light")}
            >
              {on && <Check className="h-3.5 w-3.5" aria-hidden />}
              {text}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

/** Any, yes or no. row: the label on the left, for a list of many. */
export function Three({ label, yes, no, value, onChange, row = false }: { label: string; yes: string; no: string; value: With; onChange: (v: With) => void; row?: boolean }) {
  return (
    <div role="group" aria-label={label} className={row ? "flex items-center justify-between gap-3 py-2" : undefined}>
      <p aria-hidden className={row ? "text-[13px] text-ink" : "text-[13px] font-semibold text-ink"}>{label}</p>
      <div className={cn("inline-flex flex-shrink-0 gap-1 rounded-xl bg-page p-1", !row && "mt-1.5")}>
        {([["any", "Any"], ["yes", yes], ["no", no]] as const).map(([key, text]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={cn("h-8 rounded-lg px-3 text-[13px] font-semibold transition", value === key ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink")}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

type People = { employee: string; company: string; department: string; location: string }
export function PeopleFields({ f, put, lists, manager, onManager }: { f: People; put: (c: Partial<People>) => void; lists: PeopleLists; manager: Picked; onManager: (p: Picked) => void }) {
  return (
    <>
      <h3 className={filterHeading}>People</h3>
      <Words label="Employee" placeholder="Name or employee ID" value={f.employee} onChange={(employee) => put({ employee })} />
      <PersonPicker label="All reportees of" placeholder="Choose a manager" value={manager} onChange={onManager} />
      <div className="grid grid-cols-2 gap-2">
        <Choice label="Company" every="All companies" options={same(lists.companies)} value={f.company} onChange={(company) => put({ company })} />
        <Choice label="Location" every="All locations" options={same(lists.locations)} value={f.location} onChange={(location) => put({ location })} />
      </div>
      <Choice label="Department" every="All departments" options={same(lists.departments)} value={f.department} onChange={(department) => put({ department })} />
    </>
  )
}
