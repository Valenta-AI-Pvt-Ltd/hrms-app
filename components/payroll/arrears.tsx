"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Calculator } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import { cancelArrears, createArrears, previewArrears } from "@/server/actions/payroll/leavers"
import type { Arrears, ArrearsPreview } from "@/server/payroll/arrears"
import { box } from "./my-claims"

const STATUS = { DRAFT: ["Draft", "bg-page text-muted"], IN_PAYROLL: ["In payroll", "bg-brand-tint text-brand-dark"], PAID: ["Paid", "bg-emerald-100 text-emerald-900"], CANCELLED: ["Removed", "bg-page text-muted"] } as const
type Row = { month: string; name: string; old: string; new: string; change: string }
const signed = (v: string) => (v.startsWith("-") ? `−${rupees(v.slice(1))}` : `+${rupees(v)}`)
const Amounts = ({ rows }: { rows: Row[] }) => (
  <div className="overflow-x-auto"><table className="w-full text-left text-sm">
    <thead className="border-b border-line text-[13px] text-muted"><tr><th className="py-2 pr-3 font-semibold">For</th><th className="hidden px-3 py-2 text-right font-semibold sm:table-cell">Paid</th><th className="hidden px-3 py-2 text-right font-semibold sm:table-cell">Right amount</th><th className="py-2 pl-3 text-right font-semibold">Difference</th></tr></thead>
    <tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.month + r.name}><td className="py-2 pr-3">{r.name}<span className="block text-xs text-muted">{r.month}</span></td><td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{rupees(r.old)}</td><td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{rupees(r.new)}</td><td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-ink">{signed(r.change)}</td></tr>)}</tbody>
  </table></div>
)

export function ArrearsAdmin({ orgSlug, data: d }: { orgSlug: string; data: Arrears }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun()
  const [periodId, setPeriod] = useState(d.open[0]?.id ?? ""), [fromMonth, setFrom] = useState(d.finished.at(-1)?.month ?? ""), [employeeId, setPerson] = useState(""), [result, setResult] = useState<(ArrearsPreview & { fromMonth: string; periodId: string }) | null>(null), [removing, setRemoving] = useState<Arrears["batches"][number] | null>(null)
  const target = d.open.find((p) => p.id === periodId) ?? d.open[0], ask = (from: string, person: string) => { setFrom(from); setPerson(person); setResult(null); run(async () => { const r = await previewArrears(orgSlug, { periodId: target?.id, fromMonth: from, ...(person ? { employeeId: person } : {}) }); if (r.ok && r.data) setResult({ ...r.data, fromMonth: from, periodId: target!.id }); return r }) }
  return (
    <div className="space-y-4">
      <section className={box}>
        <h2 className="text-lg font-semibold text-ink">Calculate finished months again</h2>
        <p className="mt-0.5 max-w-3xl text-muted">A finished month never changes. This compares what was paid with today&apos;s salaries and unpaid days, and puts the difference into an open month.</p>
        {!d.finished.length || !target ? <p className="mt-3 rounded-xl bg-page p-3 text-ink">{d.finished.length ? "There is no open month to pay arrears in. Open the next month under Months." : "No month is finished yet, so there are no arrears."}</p> : (
          <form className="mt-4 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); ask(fromMonth, employeeId) }}>
            <Field label="From month"><select className={fieldCls} value={fromMonth} onChange={(e) => { setFrom(e.target.value); setResult(null) }}>{d.finished.map((m) => <option key={m.month} value={m.month}>{m.name}</option>)}</select></Field>
            <Field label="Person"><select className={fieldCls} value={employeeId} onChange={(e) => { setPerson(e.target.value); setResult(null) }}><option value="">Everybody, up to 3 months</option>{d.people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}</select></Field>
            <Field label="Pay it in"><select className={fieldCls} value={target.id} onChange={(e) => { setPeriod(e.target.value); setResult(null) }}>{d.open.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <button type="submit" disabled={pending} className={`${mainBtn} h-10`}><Calculator aria-hidden /> {pending ? "Calculating…" : "Calculate"}</button>
          </form>
        )}
        <RunMessage message={message} onlyErrors />
        {d.late.length > 0 && target && (
          <div className="mt-4 rounded-xl bg-amber-50 p-3 text-amber-900">
            <h3 className="font-semibold">Salaries that changed for a finished month</h3>
            <ul className="mt-1 divide-y divide-amber-200">{d.late.map((l) => <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{l.name} ({l.code}), from {show.day(l.from)}</span><button type="button" disabled={pending} className={plainBtn} aria-label={`Calculate the arrears of ${l.name}`} onClick={() => ask(l.fromMonth, l.employeeId)}>Calculate</button></li>)}</ul>
          </div>
        )}
      </section>
      {result && <Result key={JSON.stringify(result)} orgSlug={orgSlug} result={result} onDone={() => { setResult(null); router.refresh() }} />}
      <section className={box}>
        <h2 className="text-lg font-semibold text-ink">Arrears so far</h2>
        <ul className="mt-2 divide-y divide-line">
          {d.batches.map((b) => (
            <li key={b.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-semibold text-ink">{b.name} <span className="font-normal text-muted">{b.code}</span><span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS[b.status][1])}>{STATUS[b.status][0]}</span></p><p className="text-muted">For {b.for}{b.paidIn ? `, with ${b.settlement ? "the final settlement" : b.paidIn}` : ""}</p><p className="text-muted">{b.reason}</p></div>
                <div className="flex items-center gap-3"><span className="font-semibold tabular-nums text-ink">{signed(b.total)}</span>{b.status === "IN_PAYROLL" && !b.settlement && <button type="button" className={plainBtn} aria-label={`Remove the arrears of ${b.name}`} onClick={() => setRemoving(b)}>Remove</button>}</div>
              </div>
              <details className="mt-1"><summary className="cursor-pointer text-[13px] font-semibold text-ink">Amounts</summary><Amounts rows={b.rows} /></details>
            </li>
          ))}
          {!d.batches.length && <li className="py-8 text-center text-muted">No arrears yet.</li>}
        </ul>
      </section>
      {removing && <Remove orgSlug={orgSlug} b={removing} onClose={() => { setRemoving(null); router.refresh() }} />}
    </div>
  )
}

function Result({ orgSlug, result: r, onDone }: { orgSlug: string; result: ArrearsPreview & { fromMonth: string; periodId: string }; onDone: () => void }) {
  const free = r.people.filter((p) => !p.stop), [chosen, setChosen] = useState(new Set(free.map((p) => p.id))), [reason, setReason] = useState(""), { pending, message, run } = useRun()
  const picked = free.filter((p) => chosen.has(p.id)), toggle = (id: string) => { const next = new Set(chosen); if (!next.delete(id)) next.add(id); setChosen(next) }
  // In paise, only to add up. The server calculates everything again and compares
  const total = (picked.reduce((a, p) => a + Math.round(Number(p.total) * 100), 0) / 100).toFixed(2)
  return (
    <section className={box} aria-label="Result">
      <h2 className="text-lg font-semibold text-ink">{r.people.length ? "Differences" : "Nothing to pay"}</h2>
      <p className="text-muted">Checked: {r.months.join(", ")}.{!r.people.length && " Everybody got the right amount."}</p>
      {r.people.length > 0 && (
        <form className="mt-3 space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => createArrears(orgSlug, { periodId: r.periodId, fromMonth: r.fromMonth, employeeIds: picked.map((p) => p.id), total, reason }), onDone) }}>
          <ul className="divide-y divide-line">
            {r.people.map((p) => (
              <li key={p.id} className="py-3">
                <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-4 w-4" disabled={!!p.stop} checked={!p.stop && chosen.has(p.id)} onChange={() => toggle(p.id)} /><span className="min-w-0 flex-1 font-semibold text-ink">{p.name} <span className="font-normal text-muted">{p.code}</span></span>{p.rows.length > 0 && <span className="font-semibold tabular-nums text-ink">{signed(p.total)}</span>}</label>
                <div className="pl-7">{[...p.notes, ...(p.stop ? [p.stop] : [])].map((n) => <p key={n} className="text-amber-900">{n}</p>)}{p.rows.length > 0 && <Amounts rows={p.rows} />}</div>
              </li>
            ))}
          </ul>
          {free.length > 0 && <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]"><Field label="Reason"><input required minLength={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: raise approved late" className={fieldCls} /></Field><button type="submit" disabled={pending || !picked.length} className={`${mainBtn} h-10`}>{pending ? "Saving…" : `Add ${signed(total)} to ${r.month}`}</button></div>}
          <p className="text-xs text-muted">Provident Fund, ESI and income tax are calculated in {r.month}, together with the salary.</p>
          <RunMessage message={message} onlyErrors />
        </form>
      )}
    </section>
  )
}

function Remove({ orgSlug, b, onClose }: { orgSlug: string; b: Arrears["batches"][number]; onClose: () => void }) {
  const { pending, message, run } = useRun(), [reason, setReason] = useState("")
  return (
    <Panel title={`Remove the arrears of ${b.name}`} busy={pending} onClose={onClose}>
      <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); run(() => cancelArrears(orgSlug, { batchId: b.id, reason }), onClose) }}>
        <p className="text-muted">{signed(b.total)} is taken out of {b.paidIn}. You can calculate it again later.</p>
        <Field label="Reason"><input required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={fieldCls} /></Field>
        <RunMessage message={message} onlyErrors /><FormButtons pending={pending} label="Remove" onClose={onClose} />
      </form>
    </Panel>
  )
}
