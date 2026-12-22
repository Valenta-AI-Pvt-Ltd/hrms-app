"use client"

import { useState } from "react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { ALLOCATION_STATUS, ALLOCATION_STATUSES, MAX_REGION, type AllocationStatus } from "@/lib/general"
import { cn } from "@/lib/utils"
import { saveAllocationLog } from "@/server/actions/allocations-exits"
import type { AllocationPerson, AllocationRow } from "@/server/allocations"
import { PersonCard } from "./person-card"

type Form = { employeeId: string; status: AllocationStatus; region: string; line: string; place: string; start: string; end: string }

/** Adds an allocation, or changes one. The person of an allocation stays the same when it is changed. */
export function AllocationForm({ orgSlug, choices, lines, regions, places, editing, onClose }: {
  orgSlug: string
  choices: AllocationPerson[]
  lines: string[]
  regions: string[]
  places: string[]
  editing: AllocationRow | null
  onClose: () => void
}) {
  const { pending, message, run } = useRun()
  const first = editing ? null : choices[0]
  const empty = (p: AllocationPerson | null | undefined): Form => ({
    employeeId: p?.id ?? "",
    status: "full_time",
    region: p?.region && regions.includes(p.region) ? p.region : "",
    line: p?.line && lines.includes(p.line) ? p.line : "",
    place: "",
    start: "",
    end: "",
  })
  const [f, setF] = useState<Form>(
    editing
      ? { employeeId: editing.person.id, status: editing.status, region: editing.region, line: editing.line, place: editing.place ?? "", start: editing.start, end: editing.end ?? "" }
      : empty(first)
  )
  const put = (c: Partial<Form>) => setF((old) => ({ ...old, ...c }))
  const person = choices.find((c) => c.id === f.employeeId)
  // After "Submit & add another" the region and line boxes go back to their lists
  const [round, setRound] = useState(0)
  const send = (draft: boolean, again: boolean) =>
    run(() => saveAllocationLog(orgSlug, { ...f, region: inList(regions, f.region), line: inList(lines, f.line), place: inList(places, f.place), draft }, editing?.id), () => {
      if (again) {
        setF(empty(choices.find((c) => c.id !== f.employeeId)))
        setRound((n) => n + 1)
      } else onClose()
    })

  return (
    <Panel side wide title={editing ? `Change allocation of ${editing.person.name}` : "Add allocation"} busy={pending} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          send(false, false)
        }}
      >
        <p className="-mt-3 text-[13px] text-muted">Fields marked <span className="text-red-600">*</span> are required</p>
        <section className="space-y-3 rounded-2xl border border-line p-4">
          {editing ? (
            <p className="text-[13px] font-semibold text-ink">Employee: <span className="font-normal">{editing.person.name} · {editing.person.code}</span></p>
          ) : (
            <Field label={<>Employee <span className="text-red-600">*</span></>}>
              <select required value={f.employeeId} onChange={(e) => setF(empty(choices.find((c) => c.id === e.target.value)))} className={fieldCls}>
                {choices.length === 0 && <option value="">Nobody you can allocate</option>}
                {choices.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.code}</option>)}
              </select>
            </Field>
          )}
          {person && <PersonCard person={person} />}
        </section>

        <section className="space-y-4 rounded-2xl border border-line p-4">
          <h3 className="text-[15px] font-semibold text-ink">Allocation</h3>
          <fieldset>
            <legend className="text-[13px] font-semibold text-ink">Status <span className="text-red-600">*</span></legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {ALLOCATION_STATUSES.map((s) => (
                <button key={s} type="button" aria-pressed={f.status === s} onClick={() => put({ status: s })}
                  className={cn("rounded-xl border px-4 py-2.5 text-sm font-semibold", f.status === s ? "border-brand bg-brand-tint text-brand-dark" : "border-gray-300 bg-white text-ink hover:border-brand/50")}>
                  {ALLOCATION_STATUS[s]}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={<>Service region <span className="text-red-600">*</span></>}>
              <PickOrType key={`r${round}`} what="service region" noComma choices={regions} max={MAX_REGION} value={f.region} onChange={(region) => put({ region })} />
            </Field>
            <Field label={<>Service line <span className="text-red-600">*</span></>}>
              <PickOrType key={`l${round}`} what="service line" choices={lines} max={80} value={f.line} onChange={(line) => put({ line })} />
            </Field>
            <Field label={<>Start date <span className="text-red-600">*</span></>}>
              <input type="date" required min={person?.joinDay ?? undefined} value={f.start} onChange={(e) => put({ start: e.target.value })} className={fieldCls} />
            </Field>
            <Field label={<>End date <span className="font-normal text-muted">(leave blank if ongoing)</span></>}>
              <input type="date" min={f.start || undefined} value={f.end} onChange={(e) => put({ end: e.target.value })} className={fieldCls} />
            </Field>
            <Field label="Location">
              <PickOrType key={`p${round}`} what="location" optional choices={places} max={80} value={f.place} onChange={(place) => put({ place })} />
            </Field>
          </div>
          {person && !editing && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
              {person.current
                ? `${person.name} is now ${person.current.status === "bench" ? "on the bench" : `on ${person.current.line}`} since ${person.current.start}. That allocation ends the day before this start date, so allocations never overlap.`
                : `${person.name} has no current allocation. If they had one, it would end the day before this start date, so allocations never overlap.`}
            </p>
          )}
        </section>

        <RunMessage message={message} />
        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap justify-end gap-2 border-t border-line bg-white px-5 py-4">
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
          <button type="button" disabled={pending} onClick={() => send(true, false)} className={plainBtn}>Save draft</button>
          {!editing && <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) send(false, true) }} className={plainBtn}>Submit &amp; add another</button>}
          <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Save allocation"}</button>
        </div>
      </form>
    </Panel>
  )
}

const OTHER = "\u0000other"

/** A typed value that is already in the list, in other capitals, uses the one in the list. */
const inList = (list: string[], v: string) => list.find((x) => x.toLowerCase() === v.trim().toLowerCase()) ?? v.trim()

/**
 * A list with "Other (type a new one)" at the end. Other turns it into a text box; once saved, the new
 * value is in the list for everyone. A value of an old allocation stays choosable when it left the list.
 */
function PickOrType({ what, choices, max, value, onChange, optional = false, noComma = false }: {
  what: string
  choices: string[]
  max: number
  value: string
  onChange: (v: string) => void
  optional?: boolean // may stay empty
  noComma?: boolean // the filter keeps several of these as a comma list
}) {
  const [typing, setTyping] = useState(false)
  const shown = value && !choices.includes(value) ? [value, ...choices] : choices
  if (typing)
    return (
      <div className="flex gap-2">
        <input required={!optional} autoFocus maxLength={max} value={value} onChange={(e) => onChange(noComma ? e.target.value.replace(/,/g, "") : e.target.value)} placeholder={`Type the new ${what}`} aria-label={`New ${what}`} className={fieldCls} />
        <button type="button" onClick={() => { setTyping(false); onChange("") }} className={cn(plainBtn, "shrink-0")}>Back to list</button>
      </div>
    )
  return (
    <select required={!optional} value={value} onChange={(e) => { if (e.target.value === OTHER) { setTyping(true); onChange("") } else onChange(e.target.value) }} className={fieldCls}>
      <option value="">Select {what}</option>
      {shown.map((c) => <option key={c} value={c}>{c}</option>)}
      <option value={OTHER}>Other (type a new one)</option>
    </select>
  )
}
