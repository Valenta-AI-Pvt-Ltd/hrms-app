"use client"

import { useState } from "react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { PER_DIEM_BANDS } from "@/lib/travel"
import { cn } from "@/lib/utils"
import { saveTravelRequestAction } from "@/server/actions/travel"
import type { TravelPerson, TravelRequestRow } from "@/server/travel"

type Form = {
  employeeId: string
  fromCity: string
  toCity: string
  departureDate: string
  returnDate: string
  purpose: string
  billable: boolean
  customerName: string
  perDiem: string
  visaAgreed: boolean
}

const empty = (id: string): Form => ({ employeeId: id, fromCity: "", toCity: "", departureDate: "", returnDate: "", purpose: "", billable: false, customerName: "", perDiem: "None", visaAgreed: false })

export function RequestForm({ orgSlug, choices, isHr, selfId, editing, onClose }: { orgSlug: string; choices: TravelPerson[]; isHr: boolean; selfId: string | null; editing: TravelRequestRow | null; onClose: () => void }) {
  const { pending, message, run } = useRun()
  const first = choices.find((c) => c.id === selfId)?.id ?? choices[0]?.id ?? ""
  const [f, setF] = useState<Form>(
    editing
      ? {
          employeeId: editing.person.id, fromCity: editing.fromCity, toCity: editing.toCity, departureDate: editing.departureDate, returnDate: editing.returnDate,
          purpose: editing.purpose, billable: editing.billable, customerName: editing.customerName ?? "", perDiem: editing.perDiem ?? "None", visaAgreed: editing.visaAgreed,
        }
      : empty(first)
  )
  const put = (c: Partial<Form>) => setF((old) => ({ ...old, ...c }))

  const send = (draft: boolean) =>
    run(
      () => saveTravelRequestAction(orgSlug, { ...f, perDiem: f.perDiem === "None" ? null : (f.perDiem as (typeof PER_DIEM_BANDS)[number]), draft }, editing?.id),
      onClose
    )

  return (
    <Panel side wide title={editing ? `Travel request ${editing.code}` : "New travel request"} busy={pending} onClose={onClose}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); send(false) }}>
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
        </section>

        <section className="space-y-4 rounded-2xl border border-line p-4">
          <h3 className="text-[15px] font-semibold text-ink">The trip</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={<>From (city) <span className="text-red-600">*</span></>}>
              <input required maxLength={80} value={f.fromCity} onChange={(e) => put({ fromCity: e.target.value })} placeholder="e.g. Pune" className={fieldCls} />
            </Field>
            <Field label={<>To (city) <span className="text-red-600">*</span></>}>
              <input required maxLength={80} value={f.toCity} onChange={(e) => put({ toCity: e.target.value })} placeholder="e.g. Dubai" className={fieldCls} />
            </Field>
            <Field label={<>Departure date <span className="text-red-600">*</span></>}>
              <input type="date" required value={f.departureDate} onChange={(e) => put({ departureDate: e.target.value })} className={fieldCls} />
            </Field>
            <Field label={<>Return date <span className="text-red-600">*</span></>}>
              <input type="date" required min={f.departureDate || undefined} value={f.returnDate} onChange={(e) => put({ returnDate: e.target.value })} className={fieldCls} />
            </Field>
          </div>
          <Field label={<>Purpose of the visit <span className="text-red-600">*</span></>}>
            <textarea required rows={3} maxLength={2000} value={f.purpose} onChange={(e) => put({ purpose: e.target.value })} placeholder="e.g. Customer workshop and project kick-off" className={cn(fieldCls, "h-auto py-2")} />
          </Field>
        </section>

        <section className="space-y-4 rounded-2xl border border-line p-4">
          <h3 className="text-[15px] font-semibold text-ink">Billing &amp; allowance</h3>
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={f.billable} onChange={(e) => put({ billable: e.target.checked })} className="mt-1 h-4 w-4 rounded border-gray-300" />
            <span>
              <span className="text-[13px] font-semibold text-ink">Billable to the customer</span>
              <span className="block text-[13px] text-muted">The trip is charged to a customer project.</span>
            </span>
          </label>
          {f.billable && (
            <Field label={<>Customer name <span className="text-red-600">*</span></>}>
              <input required autoFocus maxLength={120} value={f.customerName} onChange={(e) => put({ customerName: e.target.value })} placeholder="e.g. Acme Corp" className={fieldCls} />
            </Field>
          )}
          <Field label="Per diem">
            <select value={f.perDiem} onChange={(e) => put({ perDiem: e.target.value })} className={fieldCls}>
              {PER_DIEM_BANDS.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </Field>
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={f.visaAgreed} onChange={(e) => put({ visaAgreed: e.target.checked })} className="mt-1 h-4 w-4 rounded border-gray-300" />
            <span className="text-[13px] text-ink">I agree to apply for my own visa for any overseas travel.</span>
          </label>
        </section>

        <RunMessage message={message} />
        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap justify-end gap-2 border-t border-line bg-white px-5 py-4">
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
          {(!editing || editing.draft) && <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) send(true) }} className={plainBtn}>Save draft</button>}
          <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : editing && !editing.draft ? "Save changes" : "Submit for approval"}</button>
        </div>
      </form>
    </Panel>
  )
}
