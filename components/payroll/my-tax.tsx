"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Paperclip, Plus, Trash2 } from "lucide-react"
import { Field, fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { isHealth, SECTIONS, type Section } from "@/lib/payroll/sections"
import { cn } from "@/lib/utils"
import { saveMyDeclaration } from "@/server/actions/payroll/payslips"
import type { ItemView, MyDeclaration } from "@/server/payroll/declarations"

type Row = { key: string; id?: string; section: Section; amount: string; senior: boolean; from: string; to: string; city: string }
const clean = (v: string) => v.replace(/[₹,\s]/g, "")
const whole = (v: string) => v.replace(/\.00$/, "")
const box = "rounded-2xl border border-line bg-white p-4 text-sm sm:p-6"
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
const CITIES = ["Mumbai", "Delhi", "Kolkata", "Chennai", "Bengaluru", "Hyderabad", "Pune", "Ahmedabad"]

export const proofUrl = (orgSlug: string, id: string) => `/api/payroll/proofs/${id}?orgSlug=${encodeURIComponent(orgSlug)}`
export function ItemState({ item: i }: { item: ItemView }) {
  const part = i.status === "ACCEPTED" && i.accepted !== i.declared
  const [label, color] = i.status === "REJECTED" ? ["Not accepted", "bg-red-100 text-red-900"] : part ? [`${rupees(i.accepted!)} accepted`, "bg-amber-100 text-amber-900"] : i.status === "ACCEPTED" ? ["Accepted", "bg-emerald-100 text-emerald-900"] : i.status === "PROOF_SENT" ? ["Proof sent, waits for HR", "bg-brand-tint text-brand-dark"] : ["No proof yet", "bg-page text-muted"]
  return <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", color)}>{label}</span>
}
export const itemFacts = (i: ItemView) => i.section === "RENT" ? `${rupees(i.details.monthlyRent ?? "0")} a month, ${monthLabel(i.details.from!)} to ${monthLabel(i.details.to!)}, ${i.details.city}` : i.details.senior ? "A person of 60 years or more is insured" : ""

export function MyTax({ orgSlug, data: d }: { orgSlug: string; data: MyDeclaration }) {
  const show = useDisplay(), w = d.windows, sent = d.status !== null && d.status !== "OPEN"
  const dates = (r: { opens: string | null; closes: string | null; open: boolean }) => !r.opens ? "HR has not set the dates yet" : r.open ? `Open until ${show.day(r.closes!)}` : `${show.day(r.opens)} to ${show.day(r.closes!)}, closed now`
  return (
    <div className="space-y-4">
      <Compare d={d} />
      <section className={box}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold text-ink">Declaration for {w.taxYear}</h2><p className="text-muted">{sent ? `Sent to HR${d.submittedAt ? ` on ${show.day(d.submittedAt.slice(0, 10))}` : ""}` : d.status ? "Draft. Payroll does not use it until you send it." : "Not started. Without a declaration, payroll uses the new regime."}</p></div>
          <dl className="text-[13px]"><div className="flex gap-2"><dt className="text-muted">Declaration</dt><dd>{dates(w.declaration)}</dd></div><div className="flex gap-2"><dt className="text-muted">Proofs</dt><dd>{dates(w.proof)}</dd></div></dl>
        </div>
        {w.declaration.open ? <Form key={d.items.map((i) => i.id).join() + d.status} orgSlug={orgSlug} d={d} sent={sent} /> : <p className="mt-4 text-ink">Tax regime: <b className="font-semibold">{d.regime === "OLD" ? "old" : "new"}</b></p>}
      </section>
      {d.items.length > 0 && (sent || !w.declaration.open) && <Proofs orgSlug={orgSlug} d={d} sent={sent} />}
      <section className={box}>
        <h2 className="font-semibold text-ink">Earlier employer in {w.taxYear}</h2>
        {d.incomes.length ? <ul className="mt-2 divide-y divide-line">{d.incomes.map((i) => <li key={i.id} className="flex flex-wrap justify-between gap-x-6 py-2"><span className="text-ink">{i.employerName}</span><span className="tabular-nums text-muted">Taxable pay {rupees(i.taxableIncome)}, tax deducted {rupees(i.taxDeducted)}</span></li>)}</ul>
          : <p className="mt-1 text-muted">Nothing is recorded. If you worked somewhere else since April, give HR the income tax statement of that employer. Without it your tax can be too low now, and you pay the rest later.</p>}
      </section>
    </div>
  )
}

function Compare({ d }: { d: MyDeclaration }) {
  const c = d.compare, less = c?.new && c.old ? (Number(c.old.tax) < Number(c.new.tax) ? "OLD" : Number(c.new.tax) < Number(c.old.tax) ? "NEW" : null) : null
  return (
    <section className={box}>
      <h2 className="text-lg font-semibold text-ink">Which tax regime costs less?</h2>
      {!c ? <p className="mt-1 text-muted">The comparison appears when HR has set up your salary and the income tax rules.</p> : (
        <>
          <p className="text-muted">Estimated income tax of the whole year, with your present salary and your saved declaration.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">{([["NEW", "New regime", c.new], ["OLD", "Old regime", c.old]] as const).map(([k, title, r]) => (
            <div key={k} className={cn("rounded-2xl border p-4", less === k ? "border-brand bg-brand-tint" : "border-line bg-page")}>
              <h3 className="flex flex-wrap items-center gap-2 font-semibold text-ink">{title}{d.regime === k && <span className="rounded-full bg-ink px-2 py-0.5 text-xs text-white">Your choice</span>}{less === k && <span className="text-xs text-brand-dark">Less tax</span>}</h3>
              {r ? <><p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{rupees(r.tax)}</p><p className="text-muted">on an income of {rupees(r.income)}{k === "OLD" ? `, after savings of ${rupees(r.savings)}` : ", without tax savings"}</p></> : <p className="mt-1 text-muted">Not ready. HR must first confirm the rules of this regime, or your date of birth is missing.</p>}
            </div>
          ))}</div>
          {!c.complete && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-900">Your pay of earlier months in this tax year is not recorded, so the real income and tax are higher. Ask HR to add it before you choose.</p>}
          <p className="mt-3 text-xs text-muted">An estimate, not tax advice. A bonus or a new salary changes it.</p>
        </>
      )}
    </section>
  )
}

const rowOf = (i: ItemView): Row => ({ key: i.id, id: i.id, section: i.section, amount: whole(i.section === "RENT" ? i.details.monthlyRent ?? "" : i.declared), senior: !!i.details.senior, from: i.details.from ?? "", to: i.details.to ?? "", city: i.details.city ?? "" })

function Form({ orgSlug, d, sent }: { orgSlug: string; d: MyDeclaration; sent: boolean }) {
  const router = useRouter(), { pending, message, run } = useRun(), [regime, setRegime] = useState(d.regime), [rows, setRows] = useState<Row[]>(d.items.map(rowOf))
  const empty = (section: Section): Row => ({ key: `new-${section}-${rows.length}-${rows.filter((r) => r.section === section).length}`, section, amount: "", senior: false, from: d.months[0], to: d.months[11], city: "" })
  const set = (key: string, change: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)))
  const save = (submit: boolean) => run(() => saveMyDeclaration(orgSlug, {
    taxYear: d.windows.taxYear, regime, submit,
    items: rows.map((r) => r.section === "RENT" ? { id: r.id, section: r.section, monthlyRent: clean(r.amount), from: r.from, to: r.to, city: r.city } : { id: r.id, section: r.section, amount: clean(r.amount), ...(isHealth(r.section) ? { senior: r.senior } : {}) }),
  }), () => router.refresh())
  const free = (Object.keys(SECTIONS) as Section[]).filter((s) => s === "RENT" || !rows.some((r) => r.section === s))
  return (
    <form className="mt-5 space-y-5" onSubmit={(e) => { e.preventDefault(); save((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "draft") }}>
      <fieldset>
        <legend className="font-semibold text-ink">Tax regime</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">{([["NEW", "New regime", "Lower rates, without tax savings"], ["OLD", "Old regime", "Higher rates, with the tax savings below"]] as const).map(([k, title, about]) => (
          <label key={k} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3", regime === k ? "border-brand bg-brand-tint" : "border-line")}><input type="radio" name="regime" className="mt-1" checked={regime === k} onChange={() => setRegime(k)} /><span><span className="block font-semibold text-ink">{title}</span><span className="text-muted">{about}</span></span></label>
        ))}</div>
      </fieldset>
      <div>
        <h3 className="font-semibold text-ink">Tax savings</h3>
        <p className="text-muted">Enter the amounts of the whole year. They count only in the old regime. You can enter them to compare.</p>
        <ul className="mt-3 space-y-3">{rows.map((r) => (
          <li key={r.key} className="rounded-xl bg-page p-3 sm:p-4">
            <div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-ink">{SECTIONS[r.section].label}</p><p className="text-[13px] text-muted">{SECTIONS[r.section].about}</p></div>
              <button type="button" aria-label={`Remove ${SECTIONS[r.section].label}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-muted hover:bg-white hover:text-red-700"><Trash2 className="h-4 w-4" aria-hidden /></button></div>
            <div className="mt-2 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={r.section === "RENT" ? "Rent of one month (₹)" : "Amount of the year (₹)"}><input required inputMode="decimal" value={r.amount} onChange={(e) => set(r.key, { amount: e.target.value })} className={fieldCls} /></Field>
              {isHealth(r.section) && <label className="flex items-center gap-2 pb-2.5 sm:col-span-2"><input type="checkbox" checked={r.senior} onChange={(e) => set(r.key, { senior: e.target.checked })} /> An insured person is 60 years or older</label>}
              {r.section === "RENT" && <>
                {(["from", "to"] as const).map((k) => <Field key={k} label={k === "from" ? "First month" : "Last month"}><select value={r[k]} onChange={(e) => set(r.key, { [k]: e.target.value })} className={fieldCls}>{d.months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></Field>)}
                <Field label="City"><input required list="tax-cities" maxLength={80} value={r.city} onChange={(e) => set(r.key, { city: e.target.value })} className={fieldCls} /></Field>
              </>}
            </div>
          </li>
        ))}</ul>
        <datalist id="tax-cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
        {rows.length < 20 && <label className="mt-3 inline-flex max-w-full items-center gap-2 font-semibold text-brand"><Plus className="h-4 w-4 flex-shrink-0" aria-hidden /><select aria-label="Add a tax saving" value="" onChange={(e) => { if (e.target.value) setRows([...rows, empty(e.target.value as Section)]) }} className="h-10 min-w-0 rounded-xl border border-gray-300 bg-white px-3 text-sm font-normal text-ink"><option value="">Add a tax saving</option>{free.map((s) => <option key={s} value={s}>{SECTIONS[s].label}</option>)}</select></label>}
      </div>
      <RunMessage message={message} />
      <div className="flex flex-wrap items-center gap-2.5">
        <button type="submit" value="send" disabled={pending} className={mainBtn}>{pending ? "Saving…" : sent ? "Save the changes" : "Send to HR"}</button>
        {!sent && <button type="submit" value="draft" disabled={pending} className={plainBtn}>Save as a draft and compare</button>}
        {sent && <span className="text-[13px] text-muted">An entry that you change must be checked by HR again.</span>}
      </div>
    </form>
  )
}

function Proofs({ orgSlug, d, sent }: { orgSlug: string; d: MyDeclaration; sent: boolean }) {
  const router = useRouter(), { pending, message, run } = useRun(), open = sent && d.windows.proof.open
  const call = (id: string, init: RequestInit) => run(async () => {
    const res = await fetch(proofUrl(orgSlug, id), init), text = await res.json().catch(() => null) as { message?: string } | null
    return { ok: res.ok, message: text?.message ?? "The file could not be saved. Please try again." }
  }, () => router.refresh())
  const add = (itemId: string, file?: File) => { if (!file) return; const body = new FormData(); body.set("file", file); call(itemId, { method: "POST", body }) }
  return (
    <section className={box}>
      <h2 className="font-semibold text-ink">Your entries and proofs</h2>
      <p className="text-muted">{open ? "Add a receipt or certificate for each entry: PDF, JPG or PNG, up to 10 MB." : "You can add proofs while HR keeps them open."} After the last day for proofs, only what HR accepted lowers your tax.</p>
      <ul className="mt-3 divide-y divide-line">{d.items.map((i) => {
        const done = i.status === "ACCEPTED" && i.accepted === i.declared
        return (
          <li key={i.id} className="py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><span className="font-semibold text-ink">{SECTIONS[i.section].label}</span><ItemState item={i} /><span className="tabular-nums text-ink sm:ml-auto">{rupees(i.declared)}</span></div>
            {itemFacts(i) && <p className="text-muted">{itemFacts(i)}</p>}
            {i.reason && <p className="mt-1 text-ink">HR: {i.reason}</p>}
            <ul className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
              {i.proofs.map((p) => <li key={p.id} className="flex min-w-0 items-center gap-1.5"><Paperclip className="h-4 w-4 flex-shrink-0 text-muted" aria-hidden /><a href={proofUrl(orgSlug, p.id)} target="_blank" rel="noreferrer" className="truncate text-brand underline">{p.name}</a>{open && !done && <button type="button" disabled={pending} aria-label={`Remove ${p.name}`} onClick={() => call(p.id, { method: "DELETE" })} className="p-1 text-muted hover:text-red-700"><Trash2 className="h-4 w-4" aria-hidden /></button>}</li>)}
              {open && !done && i.proofs.length < 5 && <li><label className={cn(plainBtn, "cursor-pointer focus-within:ring-2 focus-within:ring-brand/40", pending && "pointer-events-none opacity-60")}><Plus aria-hidden /> Add a proof<input type="file" accept=".pdf,.jpg,.jpeg,.png" aria-label={`Add a proof for ${SECTIONS[i.section].label}`} className="sr-only" disabled={pending} onChange={(e) => { add(i.id, e.target.files?.[0]); e.target.value = "" }} /></label></li>}
            </ul>
          </li>
        )
      })}</ul>
      <RunMessage message={message} />
    </section>
  )
}
