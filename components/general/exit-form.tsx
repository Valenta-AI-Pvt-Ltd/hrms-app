"use client"

import { useState } from "react"
import { CalendarX2, Check, ClipboardList, FileClock, HelpCircle, MessageSquareText, Send, ThumbsDown, ThumbsUp, UserRound, X, Zap } from "lucide-react"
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
        <Section n={1} icon={UserRound} title="Employee" about="Who is leaving">
          {editing ? (
            <p className="flex items-center gap-2 text-sm text-ink"><span className="font-semibold">{editing.person.name}</span><span className="rounded-full bg-page px-2 py-0.5 text-xs text-muted">#{editing.person.code}</span></p>
          ) : (
            <Field label={<>Employee <span className="text-red-600">*</span></>}>
              <select required value={f.employeeId} onChange={(e) => setF(empty(e.target.value))} disabled={!isHr} className={fieldCls}>
                {choices.length === 0 && <option value="">Nobody to choose</option>}
                {choices.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.code}</option>)}
              </select>
            </Field>
          )}
          {person && <PersonCard person={person} />}
        </Section>

        <Section n={2} icon={CalendarX2} title="Separation" about="The last working day and why">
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
        </Section>

        <Section n={3} icon={ClipboardList} title="Questionnaire" about="Optional, but it helps HR and leadership">
          <fieldset>
            <legend className="text-[13px] font-semibold text-ink">Would you work for this organisation again?</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {REJOIN_KEYS.map((k) => {
                const { icon: Icon, on } = REJOIN_LOOK[k]
                return (
                  <button key={k} type="button" aria-pressed={f.rejoin === k} onClick={() => put({ rejoin: f.rejoin === k ? null : k })}
                    className={cn("relative flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-sm font-semibold transition", f.rejoin === k ? on : "border-line bg-white text-ink hover:border-brand/50 hover:bg-page/50")}>
                    <Icon className="h-5 w-5" aria-hidden />
                    {REJOIN[k]}
                    {f.rejoin === k && <Check className="absolute right-2 top-2 h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
                  </button>
                )
              })}
            </div>
          </fieldset>
          <Field label="What did you like most about the organisation?">
            <textarea rows={3} maxLength={MAX_ANSWER} value={f.liked} aria-describedby="liked-count" onChange={(e) => put({ liked: e.target.value })} placeholder="e.g. The team, learning opportunities, flexibility" className={cn(fieldCls, "h-auto py-2.5")} />
            <Count id="liked-count" n={f.liked.length} />
          </Field>
          <Field label="Anything else you would like to share with us?">
            <textarea rows={3} maxLength={MAX_ANSWER} value={f.shared} aria-describedby="shared-count" onChange={(e) => put({ shared: e.target.value })} placeholder="Suggestions or feedback for HR and leadership" className={cn(fieldCls, "h-auto py-2.5")} />
            <Count id="shared-count" n={f.shared.length} />
          </Field>
        </Section>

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
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:flex-wrap sm:justify-end">
          <button type="button" disabled={pending} onClick={onClose} className={cn(plainBtn, btnIcon)}><X className="h-4 w-4" aria-hidden /> Cancel</button>
          {starts && <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) send(true, false) }} className={cn(plainBtn, btnIcon)}><FileClock className="h-4 w-4" aria-hidden /> Save draft</button>}
          {!editing && isHr && <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) send(false, true) }} className={cn(plainBtn, btnIcon)}>Submit &amp; add another</button>}
          <button type="submit" disabled={pending} className={cn(mainBtn, btnIcon)}><Send className="h-4 w-4" aria-hidden /> {pending ? "Saving…" : starts ? "Submit & start clearance" : "Save changes"}</button>
        </div>
      </form>
    </Panel>
  )
}

const btnIcon = "inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
const REJOIN_LOOK: Record<Rejoin, { icon: React.ComponentType<{ className?: string }>; on: string }> = {
  yes: { icon: ThumbsUp, on: "border-emerald-500 bg-emerald-50 text-emerald-800" },
  no: { icon: ThumbsDown, on: "border-red-400 bg-red-50 text-red-800" },
  maybe: { icon: HelpCircle, on: "border-amber-400 bg-amber-50 text-amber-900" },
}

function Count({ id, n }: { id: string; n: number }) {
  return <span id={id} className="mt-1 flex items-center justify-end gap-1 text-[11px] tabular-nums text-muted"><MessageSquareText className="h-3 w-3" aria-hidden />{n}/{MAX_ANSWER}</span>
}

function Section({ n, icon: Icon, title, about, children }: { n: number; icon: React.ComponentType<{ className?: string }>; title: string; about: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line">
      <div className="flex items-center gap-3 border-b border-line bg-page/50 px-4 py-3">
        <span className="relative flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-white text-brand ring-1 ring-line" aria-hidden>
          <Icon className="h-4.5 w-4.5" />
          <span className="absolute -right-1.5 -top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white">{n}</span>
        </span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          <p className="text-xs text-muted">{about}</p>
        </div>
      </div>
      <div className="space-y-4 p-4">{children}</div>
    </section>
  )
}
