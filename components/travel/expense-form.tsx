"use client"

import { useState } from "react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { EXPENSE_CATEGORIES, partsTotal, round2 } from "@/lib/travel"
import { cn } from "@/lib/utils"
import { saveTravelExpenseAction } from "@/server/actions/travel"
import type { TravelExpenseRow, TravelPerson } from "@/server/travel"

type Links = { id: string; employeeId: string; label: string }[]
type Parts = { tickets: number; lodging: number; incidentals: number; localConveyance: number; misc: number }
type Form = { employeeId: string; requestId: string; placeOfVisit: string; tripStartDate: string; tripEndDate: string; purpose: string } & Parts

const emptyParts: Parts = { tickets: 0, lodging: 0, incidentals: 0, localConveyance: 0, misc: 0 }
const empty = (id: string): Form => ({ employeeId: id, requestId: "", placeOfVisit: "", tripStartDate: "", tripEndDate: "", purpose: "", ...emptyParts })

export function ExpenseForm({ orgSlug, choices, isHr, selfId, links, editing, onClose }: { orgSlug: string; choices: TravelPerson[]; isHr: boolean; selfId: string | null; links: Links; editing: TravelExpenseRow | null; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const first = choices.find((c) => c.id === selfId)?.id ?? choices[0]?.id ?? ""
  const [f, setF] = useState<Form>(
    editing
      ? { employeeId: editing.person.id, requestId: editing.requestId ?? "", placeOfVisit: editing.placeOfVisit, tripStartDate: editing.tripStartDate, tripEndDate: editing.tripEndDate, purpose: editing.purpose, ...editing.parts }
      : empty(first)
  )
  const put = (c: Partial<Form>) => setF((old) => ({ ...old, ...c }))
  const total = partsTotal(f)
  const forThisPerson = links.filter((l) => l.employeeId === f.employeeId)

  const send = (draft: boolean) =>
    run(() => saveTravelExpenseAction(orgSlug, { ...f, requestId: f.requestId || null, totalAmount: total, draft }, editing?.id), onClose)

  const money = (key: keyof Parts, label: string) => (
    <Field label={label}>
      <input
        type="number" min={0} step="0.01" inputMode="decimal"
        value={f[key] === 0 ? "" : f[key]}
        onChange={(e) => put({ [key]: round2(Math.max(0, Number(e.target.value) || 0)) } as Partial<Form>)}
        placeholder="0.00" className={fieldCls}
      />
    </Field>
  )

  return (
    <Panel side wide title={editing ? `Travel expense ${editing.code}` : "New travel expense"} busy={pending} onClose={onClose}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (total <= 0) { e.currentTarget.reportValidity(); return } send(false) }}>
        <p className="-mt-3 text-[13px] text-muted">Fields marked <span className="text-red-600">*</span> are required</p>

        <section className="space-y-3 rounded-2xl border border-line p-4">
          {editing ? (
            <p className="text-[13px] font-semibold text-ink">Employee: <span className="font-normal">{editing.person.name} · #{editing.person.code}</span></p>
          ) : (
            <Field label={<>Employee <span className="text-red-600">*</span></>}>
              <select required value={f.employeeId} onChange={(e) => setF(empty(e.target.value))} disabled={!isHr && choices.length <= 1} className={fieldCls}>
                {choices.length === 0 && <option value="">Nobody to choose</option>}
                {choices.map((c) => <option key={c.id} value={c.id}>{c.name} · #{c.code}</option>)}
              </select>
            </Field>
          )}
          <Field label="Travel request (optional)">
            <select value={f.requestId} onChange={(e) => put({ requestId: e.target.value })} className={fieldCls}>
              <option value="">Not linked to a request</option>
              {forThisPerson.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </Field>
        </section>

        <section className="space-y-4 rounded-2xl border border-line p-4">
          <h3 className="text-[15px] font-semibold text-ink">The trip</h3>
          <Field label={<>Place of visit <span className="text-red-600">*</span></>}>
            <input required maxLength={120} value={f.placeOfVisit} onChange={(e) => put({ placeOfVisit: e.target.value })} placeholder="e.g. Dubai" className={fieldCls} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={<>Trip start date <span className="text-red-600">*</span></>}>
              <input type="date" required value={f.tripStartDate} onChange={(e) => put({ tripStartDate: e.target.value })} className={fieldCls} />
            </Field>
            <Field label={<>Trip end date <span className="text-red-600">*</span></>}>
              <input type="date" required min={f.tripStartDate || undefined} value={f.tripEndDate} onChange={(e) => put({ tripEndDate: e.target.value })} className={fieldCls} />
            </Field>
          </div>
          <Field label={<>Purpose <span className="text-red-600">*</span></>}>
            <textarea required rows={2} maxLength={2000} value={f.purpose} onChange={(e) => put({ purpose: e.target.value })} placeholder="e.g. Customer workshop" className={cn(fieldCls, "h-auto py-2")} />
          </Field>
        </section>

        <section className="space-y-4 rounded-2xl border border-line p-4">
          <h3 className="text-[15px] font-semibold text-ink">Amounts</h3>
          <p className="-mt-2 text-[13px] text-muted">Enter what each part cost. The total is added up for you.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {EXPENSE_CATEGORIES.map((c) => <div key={c.key}>{money(c.key, c.label)}</div>)}
          </div>
          <div className="flex items-center justify-between rounded-xl bg-page px-4 py-3">
            <span className="text-[13px] font-semibold text-ink">Total amount</span>
            <span className="text-lg font-semibold tabular-nums text-ink">{total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          {total <= 0 && <p className="text-[13px] text-red-600">Enter at least one amount above.</p>}
        </section>

        <RunMessage message={message} />
        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap justify-end gap-2 border-t border-line bg-white px-5 py-4">
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
          {(!editing || editing.draft) && <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) send(true) }} className={plainBtn}>Save draft</button>}
          <button type="submit" disabled={pending || total <= 0} className={mainBtn}>{pending ? "Saving…" : editing && !editing.draft ? "Save changes" : "Submit for approval"}</button>
        </div>
      </form>
    </Panel>
  )
}
