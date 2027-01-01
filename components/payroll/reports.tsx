"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { Download } from "lucide-react"
import { fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { rupees } from "@/lib/payroll/format"
import { cn } from "@/lib/utils"
import type { Report } from "@/server/payroll/reports"
import { useDownload } from "./use-download"

export const REPORT_NAMES: Record<string, { name: string; about: string }> = {
  REGISTER: { name: "Salary register", about: "Every component of every person" },
  COMPARE: { name: "Compare with last month", about: "How each net salary changed" },
  STATUTORY: { name: "PF, ESI and taxes", about: "The legal deductions of every person" },
  TAX: { name: "Income tax so far", about: "Taxable pay and tax since April, until this month" },
  BANK: { name: "Bank statement", about: "Who was paid, and the reference of the bank" },
}

export function ReportPage({ orgSlug, kind, data: d }: { orgSlug: string; kind: string; data: Report }) {
  const router = useRouter(), file = useDownload(), to = (k: string, month: string | null, page = 1) => `/${orgSlug}/payroll/reports?${new URLSearchParams({ kind: k, ...(month ? { month } : {}), ...(page > 1 ? { page: String(page) } : {}) })}`
  if (!d.month) return <p className="rounded-2xl border border-line bg-white px-4 py-12 text-center text-sm text-muted">Reports are ready once a month is locked.</p>
  const cell = (v: string, i: number) => (d.columns[i].money && v ? rupees(v) : v)
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-full text-[13px] font-semibold text-ink sm:w-64">Report<select value={kind} onChange={(e) => router.push(to(e.target.value, d.month))} className={fieldCls}>{Object.entries(REPORT_NAMES).map(([k, r]) => <option key={k} value={k}>{r.name}</option>)}</select></label>
        <label className="w-full text-[13px] font-semibold text-ink sm:w-52">Month<select value={d.month} onChange={(e) => router.push(to(kind, e.target.value))} className={fieldCls}>{d.months.map((m) => <option key={m.month} value={m.month}>{m.name}</option>)}</select></label>
        <button type="button" disabled={file.busy || !d.people} className={cn(mainBtn, "h-10 sm:ml-auto")} onClick={() => file.get(`/api/payroll/reports?${new URLSearchParams({ orgSlug, kind, month: d.month! })}`)}><Download aria-hidden /> Download CSV</button>
      </div>
      <p className="text-muted">{REPORT_NAMES[kind].about}. {d.people} {d.people === 1 ? "line" : "lines"}.</p>
      <RunMessage message={file.error ? { ok: false, text: file.error } : null} />
      <div className="overflow-x-auto rounded-2xl border border-line bg-white" tabIndex={0} role="region" aria-label={REPORT_NAMES[kind].name}>
        <table className="w-full border-collapse">
          <thead><tr className="border-b border-line bg-page text-left text-[13px] text-muted">{d.columns.map((c, i) => <th key={i} scope="col" className={cn("whitespace-nowrap px-3 py-2.5 font-semibold", c.money && "text-right")}>{c.label}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{d.rows.map((r, n) => <tr key={n} className="text-ink">{r.map((v, i) => <td key={i} className={cn("whitespace-nowrap px-3 py-2.5", d.columns[i].money && "text-right tabular-nums", i === 1 && "font-semibold")}>{cell(v, i)}</td>)}</tr>)}</tbody>
          {d.rows.length > 0 && <tfoot><tr className="border-t-2 border-line font-semibold text-ink">{d.totals.map((v, i) => <td key={i} className={cn("whitespace-nowrap px-3 py-2.5", d.columns[i].money && "text-right tabular-nums")}>{cell(v, i)}</td>)}</tr></tfoot>}
        </table>
      </div>
      {d.pages > 1 && <nav aria-label="Pages" className="flex items-center justify-center gap-3">{d.page > 1 && <Link href={to(kind, d.month, d.page - 1)} className={plainBtn}>Previous</Link>}<span className="text-muted">Page {d.page} of {d.pages}</span>{d.page < d.pages && <Link href={to(kind, d.month, d.page + 1)} className={plainBtn}>Next</Link>}</nav>}
    </div>
  )
}
