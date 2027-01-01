"use client"

import { useState, useTransition } from "react"
import { Download } from "lucide-react"
import { mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { toCsv } from "@/lib/csv"
import type { Comparison } from "@/lib/payroll/compare"
import { rupees } from "@/lib/payroll/format"
import { readSheet } from "@/lib/read-sheet"
import { comparePayroll } from "@/server/actions/payroll/runs"

const link = (text: string) => `data:text/csv;charset=utf-8,${encodeURIComponent(text)}`
const TEMPLATE = "Employee code,Gross salary,Deductions,Net salary,Basic,Provident Fund,Professional Tax,Income tax\r\nE001,150000,12200,137800,75000,3000,200,9000\r\n"
const FEW = 200
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`

/** For the first months: is this payroll the same as the one the company uses today? Nothing of the file is saved. */
export function CompareOld({ orgSlug, runId, onClose }: { orgSlug: string; runId: string; onClose: () => void }) {
  const [pending, start] = useTransition(), [error, setError] = useState<{ text: string; list: string[] } | null>(null), [d, setD] = useState<Comparison | null>(null)
  const pick = (file?: File) => {
    if (!file) return
    setError(null); setD(null)
    start(async () => {
      const rows = await readSheet(file).catch(() => "This file could not be read. Save it as .csv or .xlsx and try again.")
      if (typeof rows === "string") return setError({ text: rows, list: [] })
      const r = await comparePayroll(orgSlug, { runId, rows }).catch(() => null)
      if (!r) return setError({ text: "Could not reach the server. Try again.", list: [] })
      if (!r.ok) return setError({ text: r.message, list: [] })
      if (r.data && "errors" in r.data) return setError({ text: r.message, list: r.data.errors })
      setD(r.data ?? null)
    })
  }
  const lines = d?.different.flatMap((p) => p.cells.map((c) => ({ ...c, code: p.code, name: p.name }))) ?? [], perfect = d && !lines.length && !d.onlyHere.length && !d.onlyFile.length && !d.waiting.length
  const list = (title: string, all: string[]) => all.length > 0 && <div><p className="font-semibold">{title} ({all.length})</p><p className="mt-1 max-h-24 overflow-auto text-[13px] text-muted">{all.join(", ")}</p></div>
  const file = () => toCsv(["Code", "Name", "What", "Old payroll", "Here", "Difference"], [
    ...lines.map((l) => [l.code, l.name, l.label, Number(l.old), Number(l.now), Number(l.difference)]),
    ...d!.onlyHere.map((p) => [p.code, p.name, "Not in the file"]), ...d!.onlyFile.map((c) => [c, "", "Not in this payroll"]), ...d!.waiting.map((p) => [p.code, p.name, "No salary here until the problem is solved"]),
  ])
  return (
    <Panel wide title="Compare with your old payroll" busy={pending} onClose={onClose}>
      <div className="space-y-4 text-sm text-ink">
        <p className="text-[13px] text-muted">Choose the salary sheet of the same month. It needs the employee code and the net salary. Every other column with the name of a component is compared too. The file is not saved.</p>
        <div className="flex flex-wrap gap-2">
          <a href={link(TEMPLATE)} download="old-payroll-template.csv" className={plainBtn}><Download aria-hidden /> Download a template</a>
          <label className={`${d ? plainBtn : mainBtn} cursor-pointer focus-within:ring-2 focus-within:ring-brand/40`}>{pending ? "Working…" : d ? "Choose another file" : "Choose a .csv or .xlsx file"}<input type="file" accept=".csv,.xlsx" disabled={pending} className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = "" }} /></label>
          {d && !perfect && <a href={link(file())} download="payroll-differences.csv" className={plainBtn}><Download aria-hidden /> Download the differences</a>}
        </div>
        {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-red-800"><p className="font-semibold">{error.text}</p>{error.list.length > 0 && <ul className="mt-2 max-h-48 list-disc space-y-0.5 overflow-auto pl-5 text-[13px]">{error.list.slice(0, 100).map((e) => <li key={e}>{e}</li>)}</ul>}</div>}
        {d && (
          <>
            <div role="status" className={`rounded-xl p-3 ${perfect ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>
              <p className="font-semibold">{perfect ? `All ${people(d.same)} match` : `${people(d.same)} match, ${d.different.length} ${d.different.length === 1 ? "is" : "are"} different`}</p>
              <p className="mt-1">Net salary of the people in both: {rupees(d.net.old)} in the old payroll, {rupees(d.net.now)} here. Differences below ₹1 are not counted.</p>
            </div>
            <p className="text-[13px] text-muted">Compared: {d.compared.join(", ")}.{d.ignored.length > 0 && ` Not compared, because no component has this name: ${d.ignored.join(", ")}.`}</p>
            {lines.length > 0 && (
              <div className="max-h-96 overflow-auto rounded-xl border border-line" tabIndex={0} role="region" aria-label="Differences">
                <table className="w-full min-w-[600px] text-left">
                  <thead className="sticky top-0 bg-page text-[13px] text-muted"><tr><th className="px-3 py-2">Person</th><th className="px-3 py-2">What</th><th className="px-3 py-2 text-right">Old payroll</th><th className="px-3 py-2 text-right">Here</th><th className="px-3 py-2 text-right">Difference</th></tr></thead>
                  <tbody className="divide-y divide-line">{lines.slice(0, FEW).map((l) => <tr key={`${l.code}-${l.label}`}><td className="px-3 py-2">{l.name} <span className="text-muted">{l.code}</span></td><td className="px-3 py-2">{l.label}</td><td className="px-3 py-2 text-right tabular-nums">{rupees(l.old)}</td><td className="px-3 py-2 text-right tabular-nums">{rupees(l.now)}</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{rupees(l.difference)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            {lines.length > FEW && <p className="text-muted">The first {FEW} of {lines.length} differences. The download has all of them.</p>}
            {list("Only here, not in the file", d.onlyHere.map((p) => `${p.name} ${p.code}`))}
            {list("Only in the file, not in this payroll", d.onlyFile)}
            {list("No salary here until the problem is solved", d.waiting.map((p) => `${p.name} ${p.code}`))}
          </>
        )}
        <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Close</button>
      </div>
    </Panel>
  )
}
