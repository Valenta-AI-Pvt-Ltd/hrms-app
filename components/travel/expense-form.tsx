"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useRef, useState } from "react"
import { Camera, Eye, Paperclip, Upload, X } from "lucide-react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { EXPENSE_CATEGORIES, money, partsTotal, round2 } from "@/lib/travel"
import { cn } from "@/lib/utils"
import { removeTravelReceiptAction, saveTravelExpenseAction } from "@/server/actions/travel"
import type { TravelExpenseRow, TravelPerson, TravelReceipt } from "@/server/travel"

type Links = { id: string; employeeId: string; label: string }[]
type Parts = { tickets: number; lodging: number; incidentals: number; localConveyance: number; misc: number }
type Form = { employeeId: string; requestId: string; placeOfVisit: string; tripStartDate: string; tripEndDate: string; purpose: string } & Parts

const emptyParts: Parts = { tickets: 0, lodging: 0, incidentals: 0, localConveyance: 0, misc: 0 }
const empty = (id: string): Form => ({ employeeId: id, requestId: "", placeOfVisit: "", tripStartDate: "", tripEndDate: "", purpose: "", ...emptyParts })

export function ExpenseForm({ orgSlug, choices, isHr, selfId, links, currency, editing, onClose }: { orgSlug: string; choices: TravelPerson[]; isHr: boolean; selfId: string | null; links: Links; currency: string; editing: TravelExpenseRow | null; onClose: () => void }) {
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

  // Receipts: those already saved on the expense (editing), plus files picked now that upload after save.
  const [existing, setExisting] = useState<TravelReceipt[]>(editing?.receipts ?? [])
  const [queue, setQueue] = useState<File[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const camRef = useRef<HTMLInputElement>(null)
  const addFiles = (list: FileList | null) => { if (list) setQueue((p) => [...p, ...Array.from(list)].slice(0, 20)) }

  // Receipts can change only on a draft. So a claim with new receipts is saved as a draft first, the receipts
  // upload, and only then is it sent. The saved id is kept, so trying again updates the same claim.
  const [savedId, setSavedId] = useState<string | undefined>(editing?.id)
  const receiptsOpen = !editing || editing.draft
  const send = (draft: boolean) =>
    run(async () => {
      const claim = { ...f, requestId: f.requestId || null, totalAmount: total }
      let id = savedId
      if (queue.length) {
        const first = await saveTravelExpenseAction(orgSlug, { ...claim, draft: true }, id)
        if (!first.ok || !first.id) return first
        id = first.id
        setSavedId(id)
        for (const file of queue) {
          const body = new FormData()
          body.append("file", file)
          body.append("expenseId", id)
          const up = await fetch("/api/travel/receipt", { method: "POST", body }).catch(() => null)
          if (!up || !up.ok) {
            const j = up ? await up.json().catch(() => null) : null
            return { ok: false, message: `Saved as a draft, not sent. "${file.name}" could not be uploaded: ${j?.message ?? "check your connection"}. Remove or replace it, then save again.` }
          }
          // Uploaded: it moves from the queue to the saved list, so a retry does not upload it twice
          setQueue((q) => q.filter((x) => x !== file))
          setExisting((x) => [...x, { id: `new-${x.length}`, name: file.name, contentType: file.type || null, size: file.size }])
        }
        if (draft) return first
      }
      return saveTravelExpenseAction(orgSlug, { ...claim, draft }, id)
    }, onClose)

  const dropExisting = (id: string) => run(() => removeTravelReceiptAction(orgSlug, id), () => setExisting((x) => x.filter((r) => r.id !== id)))

  const moneyField = (key: keyof Parts, label: string) => (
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
            <Field label={<>Employee<RequiredMark /></>}>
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
          <Field label={<>Place of visit<RequiredMark /></>}>
            <input required maxLength={120} value={f.placeOfVisit} onChange={(e) => put({ placeOfVisit: e.target.value })} placeholder="e.g. Dubai" className={fieldCls} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={<>Trip start date<RequiredMark /></>}>
              <input type="date" required value={f.tripStartDate} onChange={(e) => put({ tripStartDate: e.target.value })} className={fieldCls} />
            </Field>
            <Field label={<>Trip end date<RequiredMark /></>}>
              <input type="date" required min={f.tripStartDate || undefined} value={f.tripEndDate} onChange={(e) => put({ tripEndDate: e.target.value })} className={fieldCls} />
            </Field>
          </div>
          <Field label={<>Purpose<RequiredMark /></>}>
            <textarea required rows={2} maxLength={2000} value={f.purpose} onChange={(e) => put({ purpose: e.target.value })} placeholder="e.g. Customer workshop" className={cn(fieldCls, "h-auto py-2")} />
          </Field>
        </section>

        <section className="space-y-4 rounded-2xl border border-line p-4">
          <h3 className="text-[15px] font-semibold text-ink">Amounts<RequiredMark /></h3>
          <p className="-mt-2 text-[13px] text-muted">Enter what each part cost. The total is added up for you.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {EXPENSE_CATEGORIES.map((c) => <div key={c.key}>{moneyField(c.key, c.label)}</div>)}
          </div>
          <div className="flex items-center justify-between rounded-xl bg-page px-4 py-3">
            <span className="text-[13px] font-semibold text-ink">Total amount</span>
            <span className="text-lg font-semibold tabular-nums text-ink">{money(total, currency)}</span>
          </div>
          {total <= 0 && <p className="text-[13px] text-red-600">Enter at least one amount above.</p>}
        </section>

        <section className="space-y-3 rounded-2xl border border-line p-4">
          <h3 className="text-[15px] font-semibold text-ink">Receipts</h3>
          <p className="-mt-2 text-[13px] text-muted">Attach a photo or PDF of each receipt. You can take a photo or upload a file.</p>

          {(existing.length > 0 || queue.length > 0) && (
            <ul className="space-y-1.5">
              {existing.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2"><Paperclip className="h-3.5 w-3.5 flex-shrink-0 text-muted" aria-hidden /><span className="truncate text-ink">{r.name}</span></span>
                  <span className="flex flex-shrink-0 items-center gap-1.5">
                    {!r.id.startsWith("new-") && <a href={`/api/travel/receipt?id=${r.id}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-full border border-gray-300 px-3 text-xs font-semibold text-ink hover:bg-page"><Eye className="h-3.5 w-3.5" aria-hidden /> View</a>}
                    {receiptsOpen && !r.id.startsWith("new-") && <button type="button" disabled={pending} onClick={() => dropExisting(r.id)} aria-label={`Remove ${r.name}`} className="text-gray-300 hover:text-red-600 disabled:opacity-50"><X className="h-4 w-4" aria-hidden /></button>}
                  </span>
                </li>
              ))}
              {queue.map((file, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2"><Paperclip className="h-3.5 w-3.5 flex-shrink-0 text-muted" aria-hidden /><span className="truncate text-ink">{file.name}</span><span className="flex-shrink-0 text-xs text-muted">not uploaded yet</span></span>
                  <button type="button" onClick={() => setQueue((p) => p.filter((_, j) => j !== i))} aria-label={`Remove ${file.name}`} className="flex-shrink-0 text-gray-300 hover:text-red-600"><X className="h-4 w-4" aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}

          {receiptsOpen ? (<><div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-gray-300 px-4 text-sm font-semibold text-ink hover:bg-page"><Upload className="h-4 w-4" aria-hidden /> Upload file</button>
            <button type="button" onClick={() => camRef.current?.click()} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-gray-300 px-4 text-sm font-semibold text-ink hover:bg-page"><Camera className="h-4 w-4" aria-hidden /> Take photo</button>
            <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = "" }} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = "" }} />
          </div>
          <p className="text-xs text-muted">Receipts upload when you save. PDF, JPG or PNG, up to 10 MB each.</p></>
          ) : (
            <p className="text-xs text-muted">This claim was sent, so its receipts stay as they were sent.</p>
          )}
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
