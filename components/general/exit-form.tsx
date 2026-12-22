"use client"

import { useState } from "react"
import { Zap } from "lucide-react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { useDisplay } from "@/components/display-provider"
import { MAX_ANSWER, MAX_REASON_OTHER, REASON_KEYS, REASONS, REJOIN, REJOIN_KEYS, type Reason, type Rejoin } from "@/lib/general"
import { cn } from "@/lib/utils"
import { saveExitInterview } from "@/server/actions/allocations-exits"
import type { ExitPerson, ExitRow } from "@/server/exit-interviews"
import { PersonCard } from "./person-card"

type Form = { employeeId: string; separation: string; reason: Reason | ""; reasonOther: string; rejoin: Rejoin | null; liked: string; shared: string }

/** A new exit interview, or a change to one. Submitting a new one starts the clearance. */
export function ExitForm({ orgSlug, choices, isHr, editing, onClose }: { orgSlug: string; choices: ExitPerson[]; isHr: boolean; editing: ExitRow | null; onClose: () => void }) {
  const show = useDisplay()
  const { pending, message, run } = useRun()
  const empty = (id: string): Form => ({ employeeId: id, separation: "", reason: "", reasonOther: "", rejoin: null, liked: "", shared: "" })
  const [f, setF] = useState<Form>(
    editing
      ? { employeeId: editing.person.id, separation: editing.separation, reason: editing.reason, reasonOther: editing.reasonOther, rejoin: editing.rejoin, liked: editing.liked, shared: editing.shared }
      : empty(choices[0]?.id ?? "")
  )
  const put = (c: Partial<Form>) => setF((old) => ({ ...old, ...c }))
  const person = choices.find((c) => c.id === f.employeeId)
  const name = editing?.person.name ?? person?.name ?? "this person"
  // A submitted one has its clearance already; a draft or a new one starts it
  const starts = !editing || editing.draft

  const send = (draft: boolean, again: boolean) =>
    run(
      () => saveExitInterview(orgSlug, { ...f, reason: f.reason as Reason, draft, version: editing?.version ?? "" }, editing?.id),
      () => (again ? setF(empty(choices.find((c) => c.id !== f.employeeId)?.id ?? "")) : onClose())
    )

  return (
    <Panel side wide title={editing ? `Exit interview of ${editing.person.name}` : "Add exit interview"} busy={pending} onClose={onClose}>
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
              <select required value={f.employeeId} onChange={(e) => setF(empty(e.target.value))} disabled={!isHr} className={fieldCls}>
                {choices.length === 0 && <option value="">Nobody to choose</option>}
                {choices.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.code}</option>)}
              </select>
            </Field>
          )}
          {person && <PersonCard person={person} />}
        </section>

        <section className="space-y-4 rounded-2xl border border-line p-4">
          <h3 className="text-[15px] font-semibold text-ink">Separation</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={<>Separation date <span className="text-red-600">*</span></>}>
              <input type="date" required min={person?.joinDay ?? undefined} value={f.separation} onChange={(e) => put({ separation: e.target.value })} className={fieldCls} />
            </Field>
            <Field label={<>Reason for leaving <span className="text-red-600">*</span></>}>
              <select required value={f.reason} onChange={(e) => put({ reason: e.target.value as Reason })} className={fieldCls}>
                <option value="">Select a reason</option>
                {REASON_KEYS.map((k) => <option key={k} value={k}>{REASONS[k]}</option>)}
              </select>
            </Field>
            {f.reason === "other" && (
              <div className="sm:col-span-2">
                <Field label={<>What is the other reason? <span className="text-red-600">*</span></>}>
                  <input required autoFocus maxLength={MAX_REASON_OTHER} value={f.reasonOther} onChange={(e) => put({ reasonOther: e.target.value })} placeholder="e.g. Starting my own business" className={fieldCls} />
                </Field>
              </div>
            )}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-line p-4">
          <h3 className="text-[15px] font-semibold text-ink">Questionnaire</h3>
          <fieldset>
            <legend className="text-[13px] font-semibold text-ink">Would you work for this organisation again?</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {REJOIN_KEYS.map((k) => (
                <button key={k} type="button" aria-pressed={f.rejoin === k} onClick={() => put({ rejoin: f.rejoin === k ? null : k })}
                  className={cn("min-w-16 rounded-xl border px-4 py-2.5 text-sm font-semibold", f.rejoin === k ? "border-brand bg-brand-tint text-brand-dark" : "border-gray-300 bg-white text-ink hover:border-brand/50")}>
                  {REJOIN[k]}
                </button>
              ))}
            </div>
          </fieldset>
          <Field label="What did you like most about the organisation?">
            <textarea rows={3} maxLength={MAX_ANSWER} value={f.liked} onChange={(e) => put({ liked: e.target.value })} placeholder="e.g. The team, learning opportunities, flexibility" className={cn(fieldCls, "h-auto py-2")} />
          </Field>
          <Field label="Anything else you would like to share with us?">
            <textarea rows={3} maxLength={MAX_ANSWER} value={f.shared} onChange={(e) => put({ shared: e.target.value })} placeholder="Suggestions or feedback for HR and leadership" className={cn(fieldCls, "h-auto py-2")} />
          </Field>
        </section>

        {starts && (
          <div className="flex gap-3 rounded-2xl border border-brand/20 bg-brand-tint/50 p-4">
            <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-brand text-white"><Zap className="h-4 w-4" aria-hidden /></span>
            <div>
              <p className="text-[15px] font-semibold text-ink">Submitting starts the clearance</p>
              <p className="mt-0.5 text-[13px] text-muted">
                A clearance form is created in <b className="text-ink">HR Desk › Clearance</b> for {name}
                {f.separation ? <>, with relieving date <b className="text-ink">{show.day(f.separation)}</b></> : null}
                {person?.manager ? <> and reporting manager {person.manager}</> : null}. The manager, IT, Admin, Finance and HR are asked to sign off. A draft starts nothing.
              </p>
            </div>
          </div>
        )}

        <RunMessage message={message} />
        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap justify-end gap-2 border-t border-line bg-white px-5 py-4">
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
          {starts && <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) send(true, false) }} className={plainBtn}>Save draft</button>}
          {!editing && isHr && <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) send(false, true) }} className={plainBtn}>Submit &amp; add another</button>}
          <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : starts ? "Submit & start clearance" : "Save changes"}</button>
        </div>
      </form>
    </Panel>
  )
}
