"use client"

import { useState } from "react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { ALLOCATION_STATUS, ALLOCATION_STATUSES, SERVICE_REGIONS, type AllocationStatus } from "@/lib/general"
import { cn } from "@/lib/utils"
import { saveAllocationLog } from "@/server/actions/allocations-exits"
import type { AllocationPerson, AllocationRow } from "@/server/allocations"
import { PersonCard } from "./person-card"

const OTHER = "\u0000other"

type Form = { employeeId: string; status: AllocationStatus; region: string; line: string; place: string; start: string; end: string }

/** Adds an allocation, or changes one. The person of an allocation stays the same when it is changed. */
export function AllocationForm({ orgSlug, choices, lines, places, editing, onClose }: {
  orgSlug: string
  choices: AllocationPerson[]
  lines: string[]
  places: string[]
  editing: AllocationRow | null
  onClose: () => void
}) {
  const { pending, message, run } = useRun()
  const first = editing ? null : choices[0]
  const empty = (p: AllocationPerson | null | undefined): Form => ({
    employeeId: p?.id ?? "",
    status: "full_time",
    region: p?.region && (SERVICE_REGIONS as readonly string[]).includes(p.region) ? p.region : "",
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
  // A line on an old allocation stays choosable even when it is not in the list any more
  const lineChoices = f.line && !lines.includes(f.line) ? [f.line, ...lines] : lines
  // "Other": type a service line that is not in the list. Once saved, it is in the list for everyone.
  const [typing, setTyping] = useState(false)

  // A typed line that is already in the list, in other capitals, uses the one in the list
  const sameLine = (l: string) => lines.find((x) => x.toLowerCase() === l.trim().toLowerCase()) ?? l.trim()
  const send = (draft: boolean, again: boolean) =>
    run(() => saveAllocationLog(orgSlug, { ...f, line: sameLine(f.line), draft }, editing?.id), () => {
      if (again) {
        setF(empty(choices.find((c) => c.id !== f.employeeId)))
        setTyping(false)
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
              <select required value={f.region} onChange={(e) => put({ region: e.target.value })} className={fieldCls}>
                <option value="">Select region</option>
                {SERVICE_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
            <Field label={<>Service line <span className="text-red-600">*</span></>}>
              {typing ? (
                <div className="flex gap-2">
                  <input required autoFocus maxLength={80} value={f.line} onChange={(e) => put({ line: e.target.value })} placeholder="Type the new service line" aria-label="New service line" className={fieldCls} />
                  <button type="button" onClick={() => { setTyping(false); put({ line: "" }) }} className={cn(plainBtn, "shrink-0")}>Back to list</button>
                </div>
              ) : (
                <select required value={f.line} onChange={(e) => { if (e.target.value === OTHER) { setTyping(true); put({ line: "" }) } else put({ line: e.target.value }) }} className={fieldCls}>
                  <option value="">Select service line</option>
                  {lineChoices.map((l) => <option key={l} value={l}>{l}</option>)}
                  <option value={OTHER}>Other (type a new one)</option>
                </select>
              )}
            </Field>
            <Field label={<>Start date <span className="text-red-600">*</span></>}>
              <input type="date" required min={person?.joinDay ?? undefined} value={f.start} onChange={(e) => put({ start: e.target.value })} className={fieldCls} />
            </Field>
            <Field label={<>End date <span className="font-normal text-muted">(leave blank if ongoing)</span></>}>
              <input type="date" min={f.start || undefined} value={f.end} onChange={(e) => put({ end: e.target.value })} className={fieldCls} />
            </Field>
            <Field label="Location">
              <select value={f.place} onChange={(e) => put({ place: e.target.value })} className={fieldCls}>
                <option value="">Select location</option>
                {(f.place && !places.includes(f.place) ? [f.place, ...places] : places).map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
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
