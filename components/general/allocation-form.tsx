"use client"

import { useState } from "react"
import { CalendarRange, Check, Info, Layers, Save, UserRound } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { ALLOCATION_STATUSES, MAX_REGION, type AllocationStatus } from "@/lib/general"
import { cn } from "@/lib/utils"
import { saveAllocationLog } from "@/server/actions/allocations-exits"
import type { AllocationPerson, AllocationRow } from "@/server/allocations"
import { PersonCard, Section } from "./person-card"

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

        <Section n={1} icon={UserRound} title="Employee" about={editing ? "The person stays the same when an allocation changes" : "Who is being allocated"}>
          {editing ? (
            <div className="flex items-center gap-3">
              <Avatar name={editing.person.name} image={editing.person.image} className="h-11 w-11 text-sm" />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-ink">{editing.person.name}</p>
                <p className="text-xs text-muted">#{editing.person.code}</p>
              </div>
            </div>
          ) : (
            <Field label={<>Employee <span className="text-red-600">*</span></>}>
              <select required value={f.employeeId} onChange={(e) => setF(empty(choices.find((c) => c.id === e.target.value)))} className={fieldCls}>
                {choices.length === 0 && <option value="">Nobody you can allocate</option>}
                {choices.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.code}</option>)}
              </select>
            </Field>
          )}
          {person && <PersonCard person={person} />}
        </Section>

        <Section n={2} icon={Layers} title="Allocation" about="Status, service region and line, and where they work">
          <fieldset>
            <legend className="text-[13px] font-semibold text-ink">Status <span className="text-red-600">*</span></legend>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
              {ALLOCATION_STATUSES.map((s) => {
                const on = f.status === s
                return (
                  <button key={s} type="button" aria-pressed={on} onClick={() => put({ status: s })}
                    className={cn("flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition", on ? "border-brand bg-brand-tint/60 ring-2 ring-brand/15" : "border-line bg-white hover:border-brand/40")}>
                    <span className={cn("flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full", on ? "bg-brand text-white" : "ring-1 ring-gray-300")} aria-hidden>{on && <Check className="h-3 w-3" strokeWidth={3} />}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink">{STATUS_LOOK[s].title}</span>
                      <span className="block text-xs text-muted">{STATUS_LOOK[s].about}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={<>Service region <span className="text-red-600">*</span></>}>
              <PickOrType key={`r${round}`} what="service region" noComma choices={regions} max={MAX_REGION} value={f.region} onChange={(region) => put({ region })} />
            </Field>
            <Field label={<>Service line <span className="text-red-600">*</span></>}>
              <PickOrType key={`l${round}`} what="service line" choices={lines} max={80} value={f.line} onChange={(line) => put({ line })} />
            </Field>
            <div className="sm:col-span-2">
              <Field label={<>Location <span className="font-normal text-muted">(optional)</span></>}>
                <PickOrType key={`p${round}`} what="location" optional choices={places} max={80} value={f.place} onChange={(place) => put({ place })} />
              </Field>
            </div>
          </div>
        </Section>

        <Section n={3} icon={CalendarRange} title="Period" about="When it starts, and when it ends if known">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={<>Start date <span className="text-red-600">*</span></>}>
              <input type="date" required min={person?.joinDay ?? undefined} value={f.start} onChange={(e) => put({ start: e.target.value })} className={fieldCls} />
            </Field>
            <Field label={<>End date <span className="font-normal text-muted">(optional)</span></>}>
              <input type="date" min={f.start || undefined} value={f.end} onChange={(e) => put({ end: e.target.value })} className={fieldCls} />
            </Field>
          </div>
          <p className="flex items-center gap-2 text-xs text-muted">
            <span className={cn("h-2 w-2 rounded-full", f.end ? "bg-gray-300" : "bg-emerald-500")} aria-hidden />
            {f.end ? "Ends on the end date" : "No end date: this allocation stays ongoing"}
          </p>
          {person && !editing && (
            <p className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[13px] text-amber-900">
              <Info className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
              <span>
                {person.current
                  ? `${person.name} is now ${person.current.status === "bench" ? "on the bench" : `on ${person.current.line}`} since ${person.current.start}. That allocation ends the day before this start date, so allocations never overlap.`
                  : `${person.name} has no current allocation. If they had one, it would end the day before this start date, so allocations never overlap.`}
              </span>
            </p>
          )}
        </Section>

        <RunMessage message={message} />
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center">
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
          <span className="hidden flex-1 sm:block" />
          <button type="button" disabled={pending} onClick={() => send(true, false)} className={plainBtn}><Save className="h-4 w-4" aria-hidden />Save draft</button>
          {!editing && <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) send(false, true) }} className={plainBtn}>Submit &amp; add another</button>}
          <button type="submit" disabled={pending} className={cn(mainBtn, "gap-2")}><Check className="h-4 w-4" aria-hidden />{pending ? "Saving…" : "Save allocation"}</button>
        </div>
      </form>
    </Panel>
  )
}

const STATUS_LOOK: Record<AllocationStatus, { title: string; about: string }> = {
  full_time: { title: "Full time", about: "Allocated all week" },
  part_time: { title: "Part time", about: "Allocated some of the week" },
  bench: { title: "Bench", about: "No allocation now" },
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
