"use client"

import { useCallback, useEffect, useState } from "react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { INDIA_STATES } from "@/lib/india-states"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import { openSalary, previewNewSalary, savePayrollDetails, sendSalary } from "@/server/actions/payroll/salaries"
import type { SalaryHistory, SalaryRow } from "@/server/payroll/salaries"
import { SalaryPreview } from "./preview"
import { usePreview } from "./use-preview"

export type StructureChoice = { id: string; name: string; from: string; components: { code: string; name: string }[] }
type Tab = "history" | "change" | "details"
const STATUS = { PENDING: ["Waiting", "bg-amber-100 text-amber-900"], APPROVED: ["Approved", "bg-emerald-100 text-emerald-900"], REJECTED: ["Rejected", "bg-red-100 text-red-900"], CANCELLED: ["Taken back", "bg-page text-muted"] } as const

export function SalaryPanel({ orgSlug, person, structures, today, onClose }: { orgSlug: string; person: SalaryRow; structures: StructureChoice[]; today: string; onClose: () => void }) {
  const [data, setData] = useState<SalaryHistory | null>(null)
  const [error, setError] = useState("")
  const [tab, setTab] = useState<Tab>(person.now || person.waiting || person.self ? "history" : "change")
  const { pending, message, run } = useRun()

  const load = useCallback(() => openSalary(orgSlug, { employeeId: person.id }).catch(() => null).then((r) => {
    if (r?.ok && r.data) setData(r.data)
    else setError(r && !r.ok ? r.message : "Could not load this salary. Close and try again.")
  }), [orgSlug, person.id])
  useEffect(() => { void load() }, [load])

  const tabs: [Tab, string][] = [["history", "Salaries"], ...(person.self ? [] : [["change", data?.salaries.some((s) => s.status === "APPROVED") ? "Revise" : "New salary"], ["details", "PF, ESI and tax state"]] as [Tab, string][])]
  return (
    <Panel side title={person.name} busy={pending} onClose={onClose}>
      <div role="tablist" aria-label="Salary" className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {tabs.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-semibold", tab === k ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink")}>{label}</button>)}
      </div>
      <div className="space-y-4">
        {person.self && <p className="rounded-xl bg-page p-3 text-sm text-muted">This is your own salary. Another admin must change it.</p>}
        <RunMessage message={message} />
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {!data && !error && <p role="status" className="text-sm text-muted">Loading…</p>}
        {data && tab === "history" && <History data={data} />}
        {data && tab === "change" && <Change orgSlug={orgSlug} data={data} structures={structures} today={today} pending={pending} onSend={(d) => run(() => sendSalary(orgSlug, d), () => { setTab("history"); void load() })} />}
        {data && tab === "details" && <Details data={data} pending={pending} onSave={(d) => run(() => savePayrollDetails(orgSlug, { ...d, employeeId: person.id }), () => void load())} />}
      </div>
    </Panel>
  )
}

function History({ data }: { data: SalaryHistory }) {
  const show = useDisplay(), day = (d: string) => show.day(d)
  if (!data.salaries.length) return <p className="rounded-2xl border border-dashed border-gray-300 p-6 text-center text-sm text-muted">No salary yet.</p>
  return (
    <ul className="space-y-3">
      {data.salaries.map((s) => (
        <li key={s.id} className="rounded-2xl border border-line p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold tabular-nums text-ink">{rupees(s.ctc)}</span><span className="text-muted">a year</span>
            <span className={cn("ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS[s.status][1])}>{STATUS[s.status][0]}</span>
          </div>
          <p className="mt-1 text-muted">From {day(s.from)}{s.to ? ` to ${day(s.to)}` : ""} · {s.structure}, version {s.version}</p>
          {s.reason && <p className="mt-1 text-muted">{s.reason}. Entered by {s.by}{s.decidedBy ? `, ${s.status === "REJECTED" ? "rejected" : "approved"} by ${s.decidedBy}` : ""}{s.alone ? " (one person)" : ""}{s.note ? `: ${s.note}` : ""}</p>}
          <details className="mt-2">
            <summary className="cursor-pointer text-[13px] font-semibold text-brand">Monthly amounts</summary>
            <dl className="mt-1">{s.lines.map((l) => <div key={l.code} className="flex justify-between gap-4 py-1"><dt>{l.name}{l.overridden && <span className="ml-1.5 text-xs text-muted">set by hand</span>}</dt><dd className="tabular-nums">{rupees(l.amount)}</dd></div>)}</dl>
          </details>
        </li>
      ))}
    </ul>
  )
}

function Change({ orgSlug, data, structures, today, pending, onSend }: { orgSlug: string; data: SalaryHistory; structures: StructureChoice[]; today: string; pending: boolean; onSend: (d: unknown) => void }) {
  const last = data.salaries.find((s) => s.status === "APPROVED")
  const [structureId, setStructure] = useState(structures.find((s) => s.id === last?.structureId)?.id ?? structures[0]?.id ?? "")
  const [way, setWay] = useState<"ctc" | "raise">("ctc")
  const [amount, setAmount] = useState("")
  const [from, setFrom] = useState(last || !data.joined ? `${today.slice(0, 7)}-01` : data.joined)
  const [reason, setReason] = useState(last ? "" : "First salary")
  const [own, setOwn] = useState<Record<string, string>>({})
  const structure = structures.find((s) => s.id === structureId)
  const overrides = Object.entries(own).filter(([code, v]) => v.trim() && structure?.components.some((c) => c.code === code)).map(([code, v]) => ({ code, amount: v.trim() }))
  const value = amount.replace(/[,\s₹]/g, "")
  const input = { employeeId: data.id, structureId, effectiveFrom: from, ...(way === "ctc" ? { ctcYear: value } : { raisePercent: value }), ...(overrides.length ? { overrides } : {}) }
  const preview = usePreview(value && from && structureId ? JSON.stringify(input) : null, (d) => previewNewSalary(orgSlug, d))

  if (!structures.length) return <p className="text-sm text-muted">Add a salary structure first, under Structures.</p>
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSend({ ...input, reason }) }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Structure"><select value={structureId} onChange={(e) => { setStructure(e.target.value); setOwn({}) }} className={fieldCls}>{structures.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="From"><input type="date" required value={from} min={data.joined ?? undefined} onChange={(e) => setFrom(e.target.value)} className={fieldCls} /></Field>
        {last && <Field label="Enter"><select value={way} onChange={(e) => { setWay(e.target.value as "ctc"); setAmount("") }} className={fieldCls}><option value="ctc">New yearly CTC</option><option value="raise">Raise in percent</option></select></Field>}
        <Field label={way === "ctc" ? "Yearly CTC (₹)" : "Raise (%)"}><input required inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={way === "ctc" ? "1800000" : "8"} className={fieldCls} /></Field>
      </div>
      <Field label="Reason"><input required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Yearly revision" className={fieldCls} /></Field>
      {structure && structure.components.length > 0 && (
        <details className="rounded-2xl border border-line p-4">
          <summary className="cursor-pointer text-[13px] font-semibold text-ink">Set monthly amounts by hand (optional)</summary>
          <p className="mt-1 text-xs text-muted">Leave a field empty to use the structure. The last component takes what is left.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">{structure.components.map((c) => <Field key={c.code} label={c.name}><input inputMode="decimal" autoComplete="off" value={own[c.code] ?? ""} onChange={(e) => setOwn({ ...own, [c.code]: e.target.value })} className={fieldCls} /></Field>)}</div>
        </details>
      )}
      {preview.loading && <p role="status" className="text-sm text-muted">Calculating…</p>}
      {preview.error && <p role="alert" className="text-sm text-red-600">{preview.error}</p>}
      {preview.data && (
        <>
          <p className="text-sm text-ink"><b className="tabular-nums">{rupees(preview.data.ctc)}</b> a year{preview.data.change ? ` (${preview.data.change})` : ""}</p>
          {preview.data.warnings.map((w) => <p key={w} className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{w}</p>)}
          <SalaryPreview data={preview.data} />
        </>
      )}
      <button type="submit" disabled={pending || !preview.data} className={mainBtn}>{pending ? "Sending…" : "Send for approval"}</button>
      <p className="text-xs text-muted">A Super Admin approves it, but not the person who entered it. A request that already waits is replaced.</p>
    </form>
  )
}

function Details({ data, pending, onSave }: { data: SalaryHistory; pending: boolean; onSave: (d: SalaryHistory["profile"]) => void }) {
  const [p, setP] = useState(data.profile)
  const known = ["male", "female"].includes((data.gender ?? "").trim().toLowerCase())
  const tick = (k: "pensionMember" | "hasDisability" | "esiCovered" | "payrollStopped", label: string, hint: string) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3"><input type="checkbox" className="mt-1" checked={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.checked })} /><span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted">{hint}</span></span></label>
  )
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(p) }}>
      <Field label="Provident Fund (PF)">
        <select value={p.pfOption} onChange={(e) => setP({ ...p, pfOption: e.target.value as typeof p.pfOption })} className={fieldCls}>
          <option value="UP_TO_CEILING">On wages up to the legal ceiling</option><option value="FULL_WAGES">On the full wages</option><option value="NOT_COVERED">Not in PF</option>
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="State of work">
          <select value={p.workState ?? ""} onChange={(e) => setP({ ...p, workState: e.target.value || null })} className={fieldCls}>
            <option value="">{data.locationState ? `Same as the office: ${INDIA_STATES[data.locationState] ?? data.locationState}` : "Not known: the office has no state"}</option>
            {Object.entries(INDIA_STATES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </Field>
        <Field label="Professional Tax table">
          <select value={p.ptTable ?? ""} onChange={(e) => setP({ ...p, ptTable: (e.target.value || null) as typeof p.ptTable })} className={fieldCls}>
            <option value="">{known ? `From the profile: ${data.gender}` : "Not known: ask your payroll adviser"}</option><option value="male">Table for men</option><option value="female">Table for women</option>
          </select>
        </Field>
      </div>
      {tick("pensionMember", "Member of the pension scheme", "Off: the whole employer share goes to PF")}
      {tick("esiCovered", "Had ESI earlier in this half year", "ESI continues until 31 March or 30 September, also after a raise")}
      {tick("hasDisability", "Higher ESI wage limit for a disability", "Only with the certificate")}
      {tick("payrollStopped", "Stop payroll for this person", "No salary is calculated while this is on")}
      {p.payrollStopped && <Field label="Why is it stopped?"><input required minLength={3} maxLength={300} value={p.stopReason ?? ""} onChange={(e) => setP({ ...p, stopReason: e.target.value })} className={fieldCls} /></Field>}
      <button type="submit" disabled={pending} className={plainBtn}>{pending ? "Saving…" : "Save details"}</button>
    </form>
  )
}
