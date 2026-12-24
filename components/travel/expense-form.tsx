"use client"

import { useState } from "react"
import { BedDouble, CalendarDays, Car, Info, MapPin, Package, Save, Send, Ticket, UserRound, UtensilsCrossed, Wallet } from "lucide-react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { EXPENSE_CATEGORIES, money, partsTotal, round2 } from "@/lib/travel"
import { cn } from "@/lib/utils"
import { saveTravelExpenseAction } from "@/server/actions/travel"
import type { TravelExpenseRow, TravelPerson } from "@/server/travel"
import { tripDays } from "./ticket"

type Links = { id: string; employeeId: string; label: string }[]
type Parts = { tickets: number; lodging: number; incidentals: number; localConveyance: number; misc: number }
type Form = { employeeId: string; requestId: string; placeOfVisit: string; tripStartDate: string; tripEndDate: string; purpose: string } & Parts

// How each part of the cost looks: its icon, and its colour in the total bar
const LOOK = {
  tickets: { icon: Ticket, tile: "bg-brand-tint text-brand", bar: "bg-brand-light" },
  lodging: { icon: BedDouble, tile: "bg-violet-50 text-violet-700", bar: "bg-violet-400" },
  incidentals: { icon: UtensilsCrossed, tile: "bg-amber-50 text-amber-700", bar: "bg-amber-400" },
  localConveyance: { icon: Car, tile: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-400" },
  misc: { icon: Package, tile: "bg-gray-100 text-gray-600", bar: "bg-gray-300" },
} as const
const PARTS = EXPENSE_CATEGORIES.map((c) => ({ ...c, ...LOOK[c.key] }))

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

  const send = (draft: boolean) =>
    run(() => saveTravelExpenseAction(orgSlug, { ...f, requestId: f.requestId || null, totalAmount: total, draft }, editing?.id), onClose)

  const days = tripDays(f.tripStartDate, f.tripEndDate)
  const symbol = currencySymbol(currency)
  const filled = PARTS.filter((p) => f[p.key] > 0)
  const field = cn(fieldCls, "rounded-xl focus:border-brand")

  return (
    <Panel side wide title={editing ? `Travel expense ${editing.code}` : "New travel expense"} busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (total <= 0) { e.currentTarget.reportValidity(); return } send(false) }}>
        <p className="-mt-3 text-[13px] text-muted">Fields marked <span className="text-red-600">*</span> are required</p>

        <Section n={1} icon={UserRound} title="Who and which trip" about="Link it to an approved travel request if there is one.">
          {editing ? (
            <p className="flex items-center gap-2 rounded-xl bg-page px-3 py-2.5 text-[13px] text-ink"><UserRound className="h-4 w-4 text-muted" aria-hidden /><strong className="font-semibold">{editing.person.name}</strong> · #{editing.person.code}</p>
          ) : (
            <Field label={<>Employee <span className="text-red-600">*</span></>}>
              <select required value={f.employeeId} onChange={(e) => setF(empty(e.target.value))} disabled={!isHr && choices.length <= 1} className={cn(field, "disabled:bg-page")}>
                {choices.length === 0 && <option value="">Nobody to choose</option>}
                {choices.map((c) => <option key={c.id} value={c.id}>{c.name} · #{c.code}</option>)}
              </select>
            </Field>
          )}
          <Field label={<>Travel request <span className="font-normal text-muted">(optional)</span></>}>
            <select value={f.requestId} onChange={(e) => put({ requestId: e.target.value })} className={field}>
              <option value="">Not linked to a request</option>
              {forThisPerson.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </Field>
          {forThisPerson.length === 0 && <p className="-mt-1 flex items-center gap-1.5 text-xs text-muted"><Info className="h-3.5 w-3.5" aria-hidden /> No approved travel request to link yet.</p>}
        </Section>

        <Section n={2} icon={MapPin} title="The trip" about="Where you went, when, and why.">
          <Field label={<>Place of visit <span className="text-red-600">*</span></>}>
            <span className="relative block">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 mt-0.75 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <input required maxLength={120} value={f.placeOfVisit} onChange={(e) => put({ placeOfVisit: e.target.value })} placeholder="e.g. Dubai" className={cn(field, "pl-9")} />
            </span>
          </Field>
          <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <Field label={<>Trip start <span className="text-red-600">*</span></>}>
              <input type="date" required value={f.tripStartDate} onChange={(e) => put({ tripStartDate: e.target.value })} className={field} />
            </Field>
            <Field label={<>Trip end <span className="text-red-600">*</span></>}>
              <input type="date" required min={f.tripStartDate || undefined} value={f.tripEndDate} onChange={(e) => put({ tripEndDate: e.target.value })} className={field} />
            </Field>
            <span className={cn("col-span-2 flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold sm:col-span-1 sm:min-w-[6.5rem]", !days && "hidden sm:flex", days ? "bg-brand-tint text-brand-dark" : "bg-page text-muted")}>
              <CalendarDays className="h-4 w-4" aria-hidden />{days ? `${days} ${days === 1 ? "day" : "days"}` : "— days"}
            </span>
          </div>
          <Field label={<>Purpose <span className="text-red-600">*</span></>}>
            <textarea required rows={2} maxLength={2000} value={f.purpose} onChange={(e) => put({ purpose: e.target.value })} placeholder="e.g. Customer workshop" className={cn(field, "h-auto py-2.5")} />
          </Field>
        </Section>

        <Section n={3} icon={Wallet} title="What it cost" about="Enter what each part cost. The total is added up for you.">
          <div className="grid gap-3 sm:grid-cols-2">
            {PARTS.map((p) => (
              <label key={p.key} className={cn("flex items-center gap-3 rounded-xl border p-2.5 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20", f[p.key] > 0 ? "border-brand-light bg-brand-tint/30" : "border-line bg-white")}>
                <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg", p.tile)} aria-hidden><p.icon className="h-4.5 w-4.5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-ink">{p.label}</span>
                  <span className="flex items-center gap-1">
                    <span className="text-sm text-muted">{symbol}</span>
                    <input
                      type="number" min={0} step="0.01" inputMode="decimal"
                      value={f[p.key] === 0 ? "" : f[p.key]}
                      onChange={(e) => put({ [p.key]: round2(Math.max(0, Number(e.target.value) || 0)) } as Partial<Form>)}
                      placeholder="0.00" aria-label={p.label}
                      className="h-7 w-full min-w-0 bg-transparent text-[15px] font-semibold tabular-nums text-ink placeholder:font-normal placeholder:text-gray-400 focus:outline-none"
                    />
                  </span>
                </span>
              </label>
            ))}
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-ink via-[#123446] to-brand p-4 text-white">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-white/75">Total amount</span>
              <span className="text-2xl font-semibold tabular-nums">{money(total, currency)}</span>
            </div>
            <span className="mt-3 flex h-2 overflow-hidden rounded-full bg-white/15" aria-hidden>
              {total > 0 && filled.map((p) => <span key={p.key} className={p.bar} style={{ width: `${(f[p.key] / total) * 100}%` }} />)}
            </span>
            {filled.length > 0 ? (
              <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/80">
                {filled.map((p) => <li key={p.key} className="flex items-center gap-1.5"><span className={cn("h-2 w-2 rounded-full", p.bar)} aria-hidden />{p.label} {Math.round((f[p.key] / total) * 100)}%</li>)}
              </ul>
            ) : (
              <p className="mt-2.5 text-xs text-amber-200">Enter at least one amount above.</p>
            )}
          </div>
        </Section>

        <RunMessage message={message} />
        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-white px-5 py-4">
          <button type="button" disabled={pending} onClick={onClose} className={cn(plainBtn, "flex-1 sm:flex-none")}>Cancel</button>
          {(!editing || editing.draft) && <button type="button" disabled={pending} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) send(true) }} className={cn(plainBtn, "flex-1 sm:flex-none")}><Save className="h-4 w-4" aria-hidden /> Save draft</button>}
          <button type="submit" disabled={pending || total <= 0} className={cn(mainBtn, "w-full gap-2 sm:w-auto")}><Send className="h-4 w-4" aria-hidden />{pending ? "Saving…" : editing && !editing.draft ? "Save changes" : "Submit for approval"}</button>
        </div>
      </form>
    </Panel>
  )
}

/** "INR" → "₹". */
function currencySymbol(currency: string) {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency
  } catch {
    return currency
  }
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
      <div className="space-y-3.5 p-4">{children}</div>
    </section>
  )
}
