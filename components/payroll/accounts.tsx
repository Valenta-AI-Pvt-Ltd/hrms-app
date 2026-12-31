"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Download } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { Field, fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { rupees } from "@/lib/payroll/format"
import { createJournal, saveMapping } from "@/server/actions/payroll/payments"
import type { Journals } from "@/server/payroll/accounts"
import { Pill } from "./payments"
import { useDownload } from "./use-download"

const KIND = { EARNING: "Pay", REIMBURSEMENT: "Costs paid back", DEDUCTION: "Deductions", EMPLOYER_CONTRIBUTION: "Paid by the company, on top" }

export function AccountsPage({ orgSlug, data: d }: { orgSlug: string; data: Journals }) {
  const router = useRouter(), show = useDisplay(), { pending, message, run } = useRun(), file = useDownload()
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-ink">Journals</h2>
        <RunMessage message={file.error ? { ok: false, text: file.error } : message} />
        <ul className="divide-y divide-line rounded-2xl border border-line bg-white text-sm">
          {d.runs.map((r) => (
            <li key={r.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-semibold text-ink">{r.title}</p>
                {!r.journals.some((j) => !j.old) && <button type="button" disabled={pending || !d.saved} className={mainBtn} aria-label={`Make the journal of ${r.title}`} onClick={() => run(() => createJournal(orgSlug, { runId: r.id }), () => router.refresh())}>Make the journal</button>}</div>
              {r.journals.map((j) => (
                <div key={j.id} className="rounded-xl bg-page p-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="flex flex-wrap items-center gap-2 text-ink">{rupees(j.total)} on each side <span className="text-muted">{show.dateTime(j.at)}</span>{j.old ? <Pill tone="wait">Old</Pill> : j.exported ? <Pill tone="good">Downloaded</Pill> : <Pill tone="info">Ready</Pill>}</p>
                    <div className="flex flex-wrap gap-2">{(["csv", "tally"] as const).map((f) => <button key={f} type="button" disabled={file.busy} className={plainBtn} aria-label={`Download the journal of ${r.title} for ${f === "csv" ? "a spreadsheet" : "Tally"}`} onClick={() => file.get(`/api/payroll/journals/${j.id}?${new URLSearchParams({ orgSlug, format: f })}`, () => router.refresh())}><Download aria-hidden /> {f === "csv" ? "CSV" : "Tally"}</button>)}</div>
                  </div>
                  {j.old && <p className="mt-2 text-amber-900">The payroll was unlocked after this journal. If it is in your books, reverse it there and use the new one.</p>}
                  <details className="mt-2"><summary className="cursor-pointer font-semibold text-ink">Entries</summary>
                    <div className="mt-2 overflow-x-auto"><table className="w-full"><thead><tr className="text-left text-[13px] text-muted"><th scope="col" className="py-1.5 pr-4 font-semibold">Account</th><th scope="col" className="py-1.5 pr-4 text-right font-semibold">Debit</th><th scope="col" className="py-1.5 text-right font-semibold">Credit</th></tr></thead>
                      <tbody className="divide-y divide-line">{j.lines.map((l, n) => <tr key={n}><td className="py-2 pr-4 text-ink">{l.account}<span className="block text-xs text-muted">{l.text}</span></td>{[l.debit, l.credit].map((v, k) => <td key={k} className={`py-2 text-right tabular-nums ${k ? "" : "pr-4"}`}>{/[1-9]/.test(v) ? rupees(v) : ""}</td>)}</tr>)}</tbody></table></div></details>
                </div>
              ))}
            </li>
          ))}
          {!d.runs.length && <li className="px-4 py-12 text-center text-muted">Journals can be made once a month is locked.</li>}
        </ul>
        {!d.saved && d.runs.length > 0 && <p className="text-sm text-muted">Save the accounts below first.</p>}
      </section>
      <MappingForm key={d.rows.map((r) => r.code).join()} orgSlug={orgSlug} d={d} />
    </div>
  )
}

function MappingForm({ orgSlug, d }: { orgSlug: string; d: Journals }) {
  const router = useRouter(), { pending, message, run } = useRun(), [control, setControl] = useState(d.control), [rows, setRows] = useState(d.rows)
  const set = (code: string, change: Partial<Journals["rows"][number]>) => setRows(rows.map((r) => (r.code === code ? { ...r, ...change } : r)))
  const box = (r: Journals["rows"][number], side: "debit" | "credit") => r.need[side]
    ? <input list="ledger-accounts" maxLength={100} value={r[side]} aria-label={`${side === "debit" ? "Debit" : "Credit"} account of ${r.name}`} placeholder="Account" onChange={(e) => set(r.code, { [side]: e.target.value })} className={`${fieldCls} mt-0`} />
    : <span className="text-muted">{control || "Salaries to pay"}</span>
  return (
    <section className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-5">
      <h2 className="text-lg font-semibold text-ink">Accounts</h2>
      <p className="max-w-3xl text-muted">{d.saved ? "Use the same names as in your accounting software. A change counts for new journals." : "These are usual names. Ask your accountant, then change them to the names in your accounting software."}</p>
      <form className="mt-4 space-y-5" onSubmit={(e) => { e.preventDefault(); run(() => saveMapping(orgSlug, { control, rows: rows.map(({ code, debit, credit, perDepartment }) => ({ code, debit, credit, perDepartment })) }), () => router.refresh()) }}>
        <datalist id="ledger-accounts">{d.accounts.map((a) => <option key={a} value={a} />)}</datalist>
        <div className="max-w-sm"><Field label="Account for salaries to pay"><input required minLength={2} maxLength={100} value={control} onChange={(e) => setControl(e.target.value)} className={fieldCls} /></Field></div>
        {(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => { const list = rows.filter((r) => r.kind === k); return list.length > 0 && (
          <fieldset key={k}><legend className="font-semibold text-ink">{KIND[k]}</legend>
            <ul className="mt-1 divide-y divide-line">{list.map((r) => (
              <li key={r.code} className="grid items-center gap-x-4 gap-y-2 py-2.5 md:grid-cols-[1.2fr_1.4fr_1.4fr_auto]">
                <span className="font-semibold text-ink">{r.name}</span>
                <div><span className="text-xs text-muted">Debit</span><div>{box(r, "debit")}</div></div><div><span className="text-xs text-muted">Credit</span><div>{box(r, "credit")}</div></div>
                <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={r.perDepartment} onChange={(e) => set(r.code, { perDepartment: e.target.checked })} aria-label={`${r.name}: one entry for each department`} /> By department</label>
              </li>
            ))}</ul></fieldset>
        ) })}
        <RunMessage message={message} />
        <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Save accounts"}</button>
      </form>
    </section>
  )
}
