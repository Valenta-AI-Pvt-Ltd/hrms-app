"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Paperclip, Plus } from "lucide-react"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { CLAIM_STATES, type ClaimState } from "@/lib/payroll/claims"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import { decideClaim, withdrawClaim } from "@/server/actions/payroll/claims"
import type { ClaimView, MyClaims } from "@/server/payroll/claims"

export const clean = (v: string) => v.replace(/[₹,\s]/g, "")
export const whole = (v: string) => v.replace(/\.00$/, "")
export const box = "rounded-2xl border border-line bg-white p-4 text-sm sm:p-6"
export const billUrl = (orgSlug: string, id: string) => `/api/payroll/claims/${id}?orgSlug=${encodeURIComponent(orgSlug)}`
const COLORS: Partial<Record<ClaimState, string>> = { PENDING: "bg-amber-100 text-amber-900", APPROVED: "bg-emerald-100 text-emerald-900", PAID: "bg-emerald-100 text-emerald-900", IN_PAYROLL: "bg-brand-tint text-brand-dark", REJECTED: "bg-red-100 text-red-900" }
export const StateBadge = ({ status }: { status: ClaimState }) => <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", COLORS[status] ?? "bg-page text-muted")}>{CLAIM_STATES[status]}</span>

/** One claim, with its bill and what somebody decided */
export function ClaimFacts({ orgSlug, c, person }: { orgSlug: string; c: ClaimView; person?: boolean }) {
  const show = useDisplay()
  return (
    <div className="min-w-0">
      <p className="font-semibold text-ink">{person ? c.person : c.type}</p>
      <p className="text-muted">{person ? `${c.type}, ` : ""}{show.day(c.spentOn)}{c.note ? `. ${c.note}` : ""}</p>
      {c.bill && <a href={billUrl(orgSlug, c.id)} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-brand underline"><Paperclip className="h-4 w-4 flex-shrink-0" aria-hidden /><span className="truncate">{c.bill}</span></a>}
      {c.reason && <p className="text-ink">Reason: {c.reason}</p>}
    </div>
  )
}
export const ClaimAmount = ({ c }: { c: ClaimView }) => (
  <p className="tabular-nums"><span className="font-semibold text-ink">{rupees(c.approved ?? c.amount)}</span>{c.approved && c.approved !== c.amount && <span className="block text-xs text-muted">of {rupees(c.amount)}</span>}</p>
)

export function MyClaimsView({ orgSlug, data: d }: { orgSlug: string; data: MyClaims }) {
  const router = useRouter(), { pending, message, run } = useRun(), [adding, setAdding] = useState(false), [deciding, setDeciding] = useState<ClaimView | null>(null)
  const may = d.paidHere && d.types.length > 0
  return (
    <div className="space-y-4">
      {d.manager && (
        <section className={box}>
          <h2 className="text-lg font-semibold text-ink">Claims of your team</h2>
          {d.team.length ? <ul className="mt-2 divide-y divide-line">{d.team.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-3"><ClaimFacts orgSlug={orgSlug} c={c} person /><div className="flex items-center gap-4"><ClaimAmount c={c} /><button type="button" className={plainBtn} aria-label={`Decide the claim of ${c.person}`} onClick={() => setDeciding(c)}>Decide</button></div></li>
          ))}</ul> : <p className="mt-1 text-muted">Nothing waits for you.</p>}
        </section>
      )}
      <section className={box}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold text-ink">Your claims</h2><p className="text-muted">Work costs that you paid yourself. After approval they come with your salary. For a trip, use a travel claim.</p></div>
          {may && <button type="button" className={mainBtn} onClick={() => setAdding(true)}><Plus aria-hidden /> New claim</button>}
        </div>
        {!may && <p className="mt-3 rounded-xl bg-page p-3 text-ink">{d.paidHere ? "HR has not set up claims yet." : "Your salary is not paid here, so a claim cannot come with it."}</p>}
        <RunMessage message={message} />
        <ul className="mt-2 divide-y divide-line">{d.mine.map((c) => (
          <li key={c.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3">
            <ClaimFacts orgSlug={orgSlug} c={c} />
            <div className="flex flex-wrap items-center gap-3"><StateBadge status={c.status} /><ClaimAmount c={c} />
              {c.status === "PENDING" && <button type="button" disabled={pending} className={plainBtn} aria-label={`Take back the claim ${c.type}`} onClick={() => { if (window.confirm("Take this claim back?")) run(() => withdrawClaim(orgSlug, { claimId: c.id }), () => router.refresh()) }}>Take back</button>}</div>
          </li>
        ))}</ul>
        {may && !d.mine.length && <p className="mt-3 text-muted">No claims yet.</p>}
      </section>
      {adding && <NewClaim orgSlug={orgSlug} d={d} onClose={() => { setAdding(false); router.refresh() }} />}
      {deciding && <DecideClaim orgSlug={orgSlug} c={deciding} onClose={() => { setDeciding(null); router.refresh() }} />}
    </div>
  )
}

function NewClaim({ orgSlug, d, onClose }: { orgSlug: string; d: MyClaims; onClose: () => void }) {
  const { pending, message, run } = useRun(), [type, setType] = useState(d.types[0].code), limit = d.types.find((t) => t.code === type)?.limit
  const send = async (body: FormData) => {
    body.set("amount", clean(String(body.get("amount"))))
    const r = await fetch(`/api/payroll/claims?orgSlug=${encodeURIComponent(orgSlug)}`, { method: "POST", body }), { message: text } = await r.json().catch(() => ({ message: "Something went wrong. Please try again." }))
    return { ok: r.ok, message: text }
  }
  return (
    <Panel title="New claim" busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const body = new FormData(e.currentTarget); run(() => send(body), onClose) }}>
        <Field label="Kind"><select name="type" value={type} onChange={(e) => setType(e.target.value)} className={fieldCls}>{d.types.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</select></Field>
        {limit && <p className="text-xs text-muted">Up to {rupees(limit)} a month</p>}
        <Field label="Date of the bill"><input type="date" name="spentOn" required max={d.today} className={fieldCls} /></Field>
        <Field label="Amount (₹)"><input name="amount" required inputMode="decimal" autoComplete="off" className={fieldCls} /></Field>
        <Field label="What was it for?"><input name="note" required minLength={3} maxLength={300} className={fieldCls} /></Field>
        <Field label="Bill (PDF, JPG or PNG)"><input type="file" name="file" required accept="application/pdf,image/jpeg,image/png" className="mt-1.5 block w-full text-sm" /></Field>
        <RunMessage message={message} onlyErrors />
        <FormButtons pending={pending} label="Send" onClose={onClose} />
      </form>
    </Panel>
  )
}

export function DecideClaim({ orgSlug, c, onClose }: { orgSlug: string; c: ClaimView; onClose: () => void }) {
  const { pending, message, run } = useRun(), [amount, setAmount] = useState(whole(c.approved ?? c.amount)), [note, setNote] = useState(c.reason ?? "")
  const less = Number(clean(amount)) < Number(c.amount) // only for the label: the server compares exactly
  const decide = (approve: boolean) => run(() => decideClaim(orgSlug, { claimId: c.id, approve, ...(approve ? { amount: clean(amount) } : {}), note: note || undefined }), onClose)
  return (
    <Panel title={`Claim of ${c.person}`} busy={pending} onClose={onClose}>
      <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); decide(true) }}>
        <div className="flex items-start justify-between gap-4 rounded-2xl bg-page p-4"><ClaimFacts orgSlug={orgSlug} c={{ ...c, reason: null }} /><p className="font-semibold tabular-nums text-ink">{rupees(c.amount)}</p></div>
        <Field label="Amount to pay (₹)"><input required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={fieldCls} /></Field>
        <Field label={less ? "Reason for less" : "Reason, needed when you reject"}><input maxLength={300} required={less} value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls} /></Field>
        <RunMessage message={message} onlyErrors />
        <div className="flex flex-wrap justify-end gap-2"><button type="button" disabled={pending} className={plainBtn} onClick={() => decide(false)}>Reject</button><button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Approve"}</button></div>
      </form>
    </Panel>
  )
}
