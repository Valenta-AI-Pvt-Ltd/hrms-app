"use client"

import { useState, useTransition } from "react"
import { Download } from "lucide-react"
import { mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { useDisplay } from "@/components/display-provider"
import { rupees } from "@/lib/payroll/format"
import { readSheet } from "@/lib/read-sheet"
import { importSalaries } from "@/server/actions/payroll/salaries"
import type { ImportLine } from "@/server/payroll/salaries"

const TEMPLATE = "Employee code,CTC year,Effective from,Reason,Structure\r\nE001,1800000,2027-04-01,Yearly revision,Standard\r\n"
type State = { ok: boolean; text: string; errors: { row: number; message: string }[]; lines: ImportLine[] }

/** Two steps: the file is checked and shown first, and saved only after that. */
export function ImportSalaries({ orgSlug, onClose }: { orgSlug: string; onClose: () => void }) {
  const show = useDisplay()
  const [pending, start] = useTransition()
  const [rows, setRows] = useState<Record<string, string>[] | null>(null)
  const [state, setState] = useState<State | null>(null)
  const [saved, setSaved] = useState(false)
  const fail = (text: string, errors: State["errors"] = []) => setState({ ok: false, text, errors, lines: [] })

  const send = async (list: Record<string, string>[], dryRun: boolean) => {
    const r = await importSalaries(orgSlug, { rows: list, dryRun }).catch(() => ({ ok: false as const, message: "Could not reach the server. Try again.", fieldErrors: undefined }))
    if (!r.ok) {
      // "rows.3.ctcyear" is line 5 of the file
      const errors = Object.entries(r.fieldErrors ?? {}).flatMap(([k, message]) => { const n = /^rows\.(\d+)/.exec(k); return n ? [{ row: Number(n[1]) + 2, message }] : [] })
      return fail(errors.length ? "Some rows have mistakes. Nothing was saved" : r.message, errors)
    }
    const d = r.data!
    setState({ ok: !d.errors.length, text: r.message, errors: d.errors, lines: d.lines })
    if (!d.errors.length) { setRows(dryRun ? list : null); setSaved(!dryRun) }
  }
  const pick = (file?: File) => {
    if (!file) return
    setState(null); setRows(null); setSaved(false)
    start(async () => {
      const list = await readSheet(file).catch(() => "This file could not be read. Save it as .csv or .xlsx and try again.")
      if (typeof list === "string") fail(list)
      else await send(list.map((r) => ({ employeecode: "", ctcyear: "", effectivefrom: "", reason: "", ...r })), true)
    })
  }
  return (
    <Panel wide title="Import salaries" busy={pending} onClose={onClose}>
      <div className="space-y-4 text-sm text-ink">
        <p className="text-[13px] text-muted">One line for each person: employee code, yearly CTC, date as 2027-04-01, reason, and the structure. Leave the structure empty to keep the present one. Every salary still needs approval.</p>
        <div className="flex flex-wrap gap-2">
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`} download="salaries-template.csv" className={plainBtn}><Download aria-hidden /> Download a template</a>
          {!saved && <label className={`${rows ? plainBtn : mainBtn} cursor-pointer focus-within:ring-2 focus-within:ring-brand/40`}>{pending ? "Working…" : rows ? "Choose another file" : "Choose a .csv or .xlsx file"}<input type="file" accept=".csv,.xlsx" disabled={pending} className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = "" }} /></label>}
        </div>
        {state && (
          <div role="status" className={`rounded-xl p-3 ${state.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>
            <p className="font-semibold">{state.text}</p>
            {state.errors.length > 0 && <ul className="mt-2 max-h-48 list-disc space-y-0.5 overflow-auto pl-5 text-[13px]">{state.errors.slice(0, 100).map((e) => <li key={`${e.row}-${e.message}`}>Row {e.row}: {e.message}</li>)}</ul>}
          </div>
        )}
        {state?.ok && state.lines.length > 0 && (
          <div className="max-h-80 overflow-auto rounded-xl border border-line">
            <table className="w-full min-w-[560px] text-left">
              <thead className="sticky top-0 bg-page text-[13px] text-muted"><tr><th className="px-3 py-2">Person</th><th className="px-3 py-2 text-right">Before</th><th className="px-3 py-2 text-right">New CTC</th><th className="px-3 py-2 text-right">Change</th><th className="px-3 py-2">From</th></tr></thead>
              <tbody className="divide-y divide-line">{state.lines.map((l) => <tr key={l.row}><td className="px-3 py-2">{l.name}</td><td className="px-3 py-2 text-right tabular-nums text-muted">{l.before ? rupees(l.before) : "None"}</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{rupees(l.after)}</td><td className="px-3 py-2 text-right tabular-nums">{l.change ?? ""}</td><td className="px-3 py-2">{show.day(l.from)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        <div className="flex gap-2">
          {rows && !saved && <button type="button" disabled={pending} onClick={() => start(() => send(rows, false))} className={mainBtn}>{pending ? "Saving…" : `Send ${rows.length} for approval`}</button>}
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Close</button>
        </div>
      </div>
    </Panel>
  )
}
