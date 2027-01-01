"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Download } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { Field, fieldCls, FormButtons, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { markFiled, saveRegistration } from "@/server/actions/payroll/payments"
import type { Returns } from "@/server/payroll/returns"
import { Pill } from "./payments"
import { useDownload } from "./use-download"

type Row = Returns["open"][number]
const NUMBER: Record<string, string> = { PF: "PF establishment code", ESI: "ESI employer code", TAN: "TAN for income tax", PT: "Professional Tax number", LWF: "Labour welfare fund number" }

export function ReturnsPage({ orgSlug, data: d }: { orgSlug: string; data: Returns }) {
  const show = useDisplay(), file = useDownload(), [mark, setMark] = useState<Row | null>(null), [number, setNumber] = useState<{ kind: string; state: string } | null>(null)
  const get = (r: Row) => file.get(`/api/payroll/returns?${new URLSearchParams({ orgSlug, kind: r.kind, month: r.month })}`)
  const list = (rows: Row[]) => rows.map((r) => (
    <li key={r.kind + r.month} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">{r.name} {!r.filed && r.due < d.today && <Pill tone="bad">Late</Pill>}{r.filed?.differs && <Pill tone="wait">Other amount</Pill>}</p>
        <p className="text-muted">{r.period}. {r.filed ? `Filed on ${show.day(r.filed.on)}, receipt ${r.filed.receipt}` : `Due on ${show.day(r.due)}`}</p>
        {r.filed?.differs && <p className="text-amber-900">Filed with {rupees(r.filed.amount)}, but the payroll now says {rupees(r.amount)}.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold tabular-nums text-ink">{rupees(r.filed?.amount ?? r.amount)}</span>
        {!d.sandbox && <button type="button" disabled={file.busy} className={plainBtn} aria-label={`Download the data of ${r.name}, ${r.period}`} onClick={() => get(r)}><Download aria-hidden /> Data</button>}
        <button type="button" className={r.filed ? plainBtn : mainBtn} aria-label={`${r.filed ? "Correct" : "Record as filed"}: ${r.name}, ${r.period}`} onClick={() => setMark(r)}>{r.filed ? "Correct" : "Filed"}</button>
      </div>
    </li>
  ))
  const wanted = [{ kind: "PF", state: "" }, { kind: "ESI", state: "" }, { kind: "TAN", state: "" }, ...d.states.map((s) => ({ kind: "PT", state: s.code }))], extra = d.numbers.filter((n) => !wanted.some((w) => w.kind === n.kind && w.state === n.state))
  return (
    <div className="space-y-6">
      <p className="rounded-2xl border border-line bg-white p-4 text-sm text-ink">Pay and file on the websites of the government with these amounts and files. Nothing is sent from here. Ask your payroll adviser to check the due days, and check each amount on the website before you pay.</p>
      <RunMessage message={file.error ? { ok: false, text: file.error } : null} />
      <section className="space-y-2"><h2 className="text-lg font-semibold text-ink">To file</h2>
        <ul className="divide-y divide-line rounded-2xl border border-line bg-white text-sm">{list(d.open)}{!d.open.length && <li className="px-4 py-12 text-center text-muted">{d.done.length ? "Everything is filed." : "Nothing to file yet. Returns appear here once a month is locked."}</li>}</ul></section>
      {d.done.length > 0 && <section className="space-y-2"><h2 className="text-lg font-semibold text-ink">Filed</h2><ul className="divide-y divide-line rounded-2xl border border-line bg-white text-sm">{list(d.done)}</ul></section>}
      <section className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-5">
        <h2 className="text-lg font-semibold text-ink">Numbers of the company</h2>
        <ul className="mt-2 divide-y divide-line">{[...wanted, ...extra].map((w) => {
          const n = d.numbers.find((x) => x.kind === w.kind && x.state === w.state), name = `${NUMBER[w.kind]}${w.state ? `, ${d.states.find((s) => s.code === w.state)?.name ?? w.state}` : ""}`
          return <li key={w.kind + w.state} className="flex flex-wrap items-center justify-between gap-3 py-2.5"><p><span className="text-muted">{name}</span><span className="block font-semibold text-ink">{n?.number ?? "Not entered"}</span></p><button type="button" className={plainBtn} aria-label={`${n ? "Change" : "Enter"} the ${name}`} onClick={() => setNumber(w)}>{n ? "Change" : "Enter"}</button></li>
        })}</ul>
      </section>
      {mark && <Filed orgSlug={orgSlug} r={mark} today={d.today} onClose={() => setMark(null)} />}
      {number && <EditNumber orgSlug={orgSlug} n={number} onClose={() => setNumber(null)} />}
    </div>
  )
}

function Filed({ orgSlug, r, today, onClose }: { orgSlug: string; r: Row; today: string; onClose: () => void }) {
  const router = useRouter(), { pending, message, run } = useRun(), [v, setV] = useState({ receiptNumber: r.filed?.receipt ?? "", filedOn: r.filed?.on ?? today, amount: r.filed?.amount ?? r.amount })
  return (
    <Panel title={`${r.name}, ${r.period}`} busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => markFiled(orgSlug, { kind: r.kind, month: r.month, ...v }), () => { onClose(); router.refresh() }) }}>
        <Field label="Number of the receipt or challan"><input required minLength={3} maxLength={60} value={v.receiptNumber} onChange={(e) => setV({ ...v, receiptNumber: e.target.value })} className={fieldCls} /></Field>
        <Field label="Day"><input required type="date" max={today} value={v.filedOn} onChange={(e) => setV({ ...v, filedOn: e.target.value })} className={fieldCls} /></Field>
        <Field label="Amount paid (₹)"><input required inputMode="decimal" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value.trim() })} className={fieldCls} /></Field>
        <RunMessage message={message} onlyErrors />
        <FormButtons pending={pending} label="Record as filed" onClose={onClose} />
      </form>
    </Panel>
  )
}

function EditNumber({ orgSlug, n, onClose }: { orgSlug: string; n: { kind: string; state: string }; onClose: () => void }) {
  const router = useRouter(), { pending, message, run } = useRun(), [number, setNumber] = useState("")
  return (
    <Panel title={NUMBER[n.kind]} busy={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => saveRegistration(orgSlug, { ...n, number }), () => { onClose(); router.refresh() }) }}>
        <Field label="Number"><input required autoComplete="off" maxLength={40} value={number} onChange={(e) => setNumber(e.target.value)} className={fieldCls} /></Field>
        <RunMessage message={message} onlyErrors />
        <FormButtons pending={pending} label="Save" onClose={onClose} />
      </form>
    </Panel>
  )
}
