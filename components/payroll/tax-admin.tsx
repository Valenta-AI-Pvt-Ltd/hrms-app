"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Paperclip, Search } from "lucide-react"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { SECTIONS } from "@/lib/payroll/sections"
import { decideTaxItem, savePreviousIncome } from "@/server/actions/payroll/payslips"
import { setDeclarationWindow } from "@/server/actions/payroll/settings"
import type { Declarations, IncomeView, ItemView } from "@/server/payroll/declarations"
import { itemFacts, ItemState, proofUrl } from "./my-tax"

type Person = Declarations["rows"][number]
const box = "h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"
const clean = (v: string) => v.replace(/[₹,\s]/g, "")
const whole = (v: string) => v.replace(/\.00$/, "")

export function TaxAdmin({ orgSlug, data: d, filter }: { orgSlug: string; data: Declarations; filter: { q: string; show: string } }) {
  const router = useRouter(), show = useDisplay(), [openId, setOpen] = useState<string | null>(null), person = d.rows.find((r) => r.id === openId)
  const go = (change: Record<string, string>) => { const q = new URLSearchParams(Object.entries({ ...filter, ...change }).filter(([, v]) => v)); return `/${orgSlug}/payroll/tax${q.size ? `?${q}` : ""}` }
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-5">
        <h2 className="font-semibold text-ink">Tax year {d.windows.taxYear}</h2>
        <p className="text-muted">{d.sent} of {d.people} people sent a declaration. {d.waiting ? `${d.waiting} ${d.waiting === 1 ? "has" : "have"} entries to check.` : "Nothing waits for you."} Without one, payroll uses the new regime.</p>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <Dates orgSlug={orgSlug} kind="DECLARATION" title="People may declare" about="Choose the regime and enter tax savings. Open it again for people who join later." value={d.windows.declaration} />
          <Dates orgSlug={orgSlug} kind="PROOF" title="People may send proofs" about="From the month with the last day, payroll uses only what you accepted." value={d.windows.proof} />
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <form className="relative min-w-52 flex-1 sm:max-w-xs" onSubmit={(e) => { e.preventDefault(); router.push(go({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() })) }}>
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden />
          <input name="q" key={filter.q} defaultValue={filter.q} aria-label="Search by name or code" placeholder="Name or code, then Enter" className={`${box} w-full pl-9`} />
        </form>
        <select aria-label="Which people" value={filter.show} onChange={(e) => router.push(go({ show: e.target.value }))} className={box}><option value="">Everybody</option><option value="WAITING">With entries to check</option><option value="SENT">Sent a declaration</option><option value="NONE">Not sent</option></select>
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-line bg-page text-[13px] text-muted"><tr><th className="px-4 py-3 font-semibold">Person</th><th className="px-3 py-3 font-semibold">Regime</th><th className="px-3 py-3 font-semibold">Declaration</th><th className="px-3 py-3 text-right font-semibold">Declared</th><th className="px-3 py-3 text-right font-semibold">Accepted</th><th className="px-3 py-3"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody className="divide-y divide-line">
            {d.rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3"><p className="font-semibold text-ink">{r.name}</p><p className="text-xs text-muted">{r.code}{r.joinedThisYear && !r.incomes.length && <span className="ml-2 text-amber-800">Joined this tax year. Ask for earlier pay</span>}</p></td>
                <td className="px-3 py-3">{r.regime === "OLD" ? "Old" : "New"}</td>
                <td className="px-3 py-3">{r.submittedAt ? show.day(r.submittedAt.slice(0, 10)) : <span className="text-muted">{r.status ? "Draft" : "Not sent"}</span>}{r.toCheck > 0 && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{r.toCheck} to check</span>}</td>
                <td className="px-3 py-3 text-right tabular-nums">{r.items.length ? rupees(r.declared) : ""}</td><td className="px-3 py-3 text-right tabular-nums">{r.items.length ? rupees(r.accepted) : ""}</td>
                <td className="px-3 py-3 text-right"><button type="button" className={plainBtn} aria-label={`Open the declaration of ${r.name}`} onClick={() => setOpen(r.id)}>Open</button></td>
              </tr>
            ))}
            {!d.rows.length && <tr><td colSpan={6} className="px-4 py-12 text-center text-muted">Nobody here. Change the search or the filter.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <span>{d.found} {d.found === 1 ? "person" : "people"}</span>
        {d.pages > 1 && <nav aria-label="Pages" className="flex items-center gap-2">{d.page > 1 && <Link className={plainBtn} href={go({ page: String(d.page - 1) })}>Back</Link>}<span>Page {d.page} of {d.pages}</span>{d.page < d.pages && <Link className={plainBtn} href={go({ page: String(d.page + 1) })}>Next</Link>}</nav>}
      </div>
      {person && <PersonPanel key={person.id} orgSlug={orgSlug} taxYear={d.windows.taxYear} p={person} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Dates({ orgSlug, kind, title, about, value }: { orgSlug: string; kind: "DECLARATION" | "PROOF"; title: string; about: string; value: { opens: string | null; closes: string | null; open: boolean } }) {
  const router = useRouter(), { pending, message, run } = useRun(), [v, setV] = useState({ opens: value.opens ?? "", closes: value.closes ?? "" })
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(() => setDeclarationWindow(orgSlug, { kind, ...v }), () => router.refresh()) }}>
      <h3 className="font-semibold text-ink">{title} <span className={value.open ? "text-emerald-800" : "font-normal text-muted"}>({value.open ? "open now" : "closed now"})</span></h3>
      <p className="text-[13px] text-muted">{about}</p>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <div className="min-w-36 flex-1"><Field label="First day"><input type="date" required value={v.opens} onChange={(e) => setV({ ...v, opens: e.target.value })} className={fieldCls} /></Field></div>
        <div className="min-w-36 flex-1"><Field label="Last day"><input type="date" required value={v.closes} onChange={(e) => setV({ ...v, closes: e.target.value })} className={fieldCls} /></Field></div>
        <button type="submit" disabled={pending || (v.opens === value.opens && v.closes === value.closes)} className={plainBtn}>{pending ? "Saving…" : "Save the dates"}</button>
      </div>
      <RunMessage message={message} onlyErrors />
    </form>
  )
}

function PersonPanel({ orgSlug, taxYear, p, onClose }: { orgSlug: string; taxYear: string; p: Person; onClose: () => void }) {
  const [edit, setEdit] = useState<IncomeView | "new" | null>(null)
  return (
    <Panel side title={p.name} onClose={onClose}>
      <div className="space-y-6 text-sm">
        {p.mine && <p className="rounded-xl bg-amber-50 p-3 text-amber-900">This is you. Another admin must check it.</p>}
        <section>
          <h3 className="font-semibold text-ink">Tax savings of {taxYear}, {p.regime === "OLD" ? "old regime" : "new regime"}</h3>
          {p.regime === "NEW" && p.items.length > 0 && <p className="text-muted">This person chose the new regime, so these entries do not lower the tax.</p>}
          {!p.items.length && <p className="text-muted">{p.regime ? "No entries." : p.status ? "The declaration is still a draft. You see it when the person sends it." : "No declaration yet."}</p>}
          <ul className="mt-2 space-y-3">{p.items.map((i) => <Item key={i.id + i.updatedAt} orgSlug={orgSlug} item={i} may={!p.mine} />)}</ul>
        </section>
        <section>
          <h3 className="font-semibold text-ink">Earlier employer in {taxYear}</h3>
          <p className="text-muted">From the income tax statement of that employer. It changes the income tax of this person.</p>
          <ul className="divide-y divide-line">{p.incomes.map((i) => <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><span className="font-semibold text-ink">{i.employerName}</span><span className="block tabular-nums text-muted">Taxable pay {rupees(i.taxableIncome)}, tax {rupees(i.taxDeducted)}, PF {rupees(i.providentFund)}</span></span>{!p.mine && <button type="button" className={plainBtn} onClick={() => setEdit(i)}>Change</button>}</li>)}</ul>
          {edit ? <Income key={edit === "new" ? "new" : edit.id} orgSlug={orgSlug} taxYear={taxYear} employeeId={p.id} value={edit === "new" ? null : edit} onClose={() => setEdit(null)} /> : !p.mine && <button type="button" className={`${plainBtn} mt-2`} onClick={() => setEdit("new")}>Add an earlier employer</button>}
        </section>
      </div>
    </Panel>
  )
}

function Item({ orgSlug, item: i, may }: { orgSlug: string; item: ItemView; may: boolean }) {
  const router = useRouter(), { pending, message, run } = useRun(), waits = i.status === "DECLARED" || i.status === "PROOF_SENT", [open, setOpen] = useState(waits)
  const [accepted, setAccepted] = useState(whole(i.accepted ?? i.declared)), [reason, setReason] = useState(i.reason ?? "")
  const less = Number(clean(accepted)) < Number(i.declared) // only to show the field: the server compares exactly
  const decide = (amount: string) => run(() => decideTaxItem(orgSlug, { itemId: i.id, updatedAt: i.updatedAt, accepted: clean(amount), reason: reason || undefined }), () => router.refresh())
  return (
    <li className="rounded-2xl border border-line p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-semibold text-ink">{SECTIONS[i.section].label}</span><ItemState item={i} /><span className="ml-auto font-semibold tabular-nums text-ink">{rupees(i.declared)}</span></div>
      {itemFacts(i) && <p className="text-muted">{itemFacts(i)}</p>}
      {i.proofs.length ? <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{i.proofs.map((p) => <li key={p.id} className="flex min-w-0 items-center gap-1.5"><Paperclip className="h-4 w-4 flex-shrink-0 text-muted" aria-hidden /><a href={proofUrl(orgSlug, p.id)} target="_blank" rel="noreferrer" className="truncate text-brand underline">{p.name}</a></li>)}</ul> : <p className="mt-1 text-amber-800">No proof is attached.</p>}
      {!open && i.reason && <p className="mt-1 text-ink">Reason: {i.reason}</p>}
      {may && (open ? (
        <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); decide(accepted) }}>
          <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <Field label="Accept (₹)"><input required inputMode="decimal" value={accepted} onChange={(e) => setAccepted(e.target.value)} className={fieldCls} /></Field>
            {less && <Field label="Why not all of it?"><input required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The receipt shows a lower amount" className={fieldCls} /></Field>}
          </div>
          <RunMessage message={message} />
          <div className="flex flex-wrap gap-2"><button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : !less ? "Accept all" : Number(clean(accepted)) === 0 ? "Reject" : "Accept this part"}</button>{!less && <button type="button" disabled={pending} className={plainBtn} onClick={() => setAccepted("0")}>Reject…</button>}{!waits && <button type="button" disabled={pending} className={plainBtn} onClick={() => setOpen(false)}>Cancel</button>}</div>
        </form>
      ) : <button type="button" className={`${plainBtn} mt-2`} onClick={() => setOpen(true)}>Change the decision</button>)}
    </li>
  )
}

const FIELDS = [["taxableIncome", "Taxable pay, before the standard deduction (₹)"], ["taxDeducted", "Income tax deducted (₹)"], ["providentFund", "Own Provident Fund (₹)"], ["professionalTax", "Professional Tax (₹)"]] as const
function Income({ orgSlug, taxYear, employeeId, value, onClose }: { orgSlug: string; taxYear: string; employeeId: string; value: IncomeView | null; onClose: () => void }) {
  const router = useRouter(), { pending, message, run } = useRun()
  const [v, setV] = useState({ employerName: value?.employerName ?? "", taxableIncome: whole(value?.taxableIncome ?? ""), taxDeducted: whole(value?.taxDeducted ?? ""), providentFund: whole(value?.providentFund ?? "0"), professionalTax: whole(value?.professionalTax ?? "0") })
  const save = (remove: boolean) => run(() => savePreviousIncome(orgSlug, { id: value?.id, remove, employeeId, taxYear, employerName: v.employerName, ...Object.fromEntries(FIELDS.map(([k]) => [k, clean(v[k])])) }), () => { onClose(); router.refresh() })
  return (
    <form className="mt-3 space-y-3 rounded-2xl bg-page p-4" onSubmit={(e) => { e.preventDefault(); save(false) }}>
      <Field label="Employer"><input required minLength={2} maxLength={120} value={v.employerName} onChange={(e) => setV({ ...v, employerName: e.target.value })} className={fieldCls} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">{FIELDS.map(([k, label]) => <Field key={k} label={label}><input required inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={fieldCls} /></Field>)}</div>
      <RunMessage message={message} />
      <div className="flex flex-wrap justify-between gap-2"><FormButtons pending={pending} label="Save" onClose={onClose} />{value && <button type="button" disabled={pending} className={plainBtn} onClick={() => { if (window.confirm(`Remove ${value.employerName}?`)) save(true) }}>Remove</button>}</div>
    </form>
  )
}
