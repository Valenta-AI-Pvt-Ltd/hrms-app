"use client"

import { useState, useTransition } from "react"
import { Download } from "lucide-react"
import { mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { readSheet } from "@/lib/read-sheet"

type Row = Record<string, string>
type Mistake = { row: number; message: string }
type Answer<L> = { ok: true; message: string; data?: { errors: Mistake[]; lines: L[] } } | { ok: false; message: string; fieldErrors?: Record<string, string> }
type State<L> = { ok: boolean; text: string; errors: Mistake[]; lines: L[] }

/** Two steps: the file is checked and shown first, and saved only after that. */
export function ImportPanel<L>({ title, about, template, fields, send, table, saveLabel, onClose }: {
  title: string
  about: string
  template: { name: string; text: string }
  /** Columns that must exist, also when the file does not have them */
  fields: string[]
  send: (rows: Row[], dryRun: boolean) => Promise<Answer<L>>
  table: (lines: L[]) => React.ReactNode
  saveLabel: (rows: number) => string
  onClose: () => void
}) {
  const [pending, start] = useTransition()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [state, setState] = useState<State<L> | null>(null)
  const [saved, setSaved] = useState(false)
  const fail = (text: string, errors: Mistake[] = []) => setState({ ok: false, text, errors, lines: [] })

  const run = async (list: Row[], dryRun: boolean) => {
    const r = await send(list, dryRun).catch((): Answer<L> => ({ ok: false, message: "Could not reach the server. Try again." }))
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
      else await run(list.map((r) => ({ ...Object.fromEntries(fields.map((f) => [f, ""])), ...r })), true)
    })
  }
  return (
    <Panel wide title={title} busy={pending} onClose={onClose}>
      <div className="space-y-4 text-sm text-ink">
        <p className="text-[13px] text-muted">{about}</p>
        <div className="flex flex-wrap gap-2">
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(template.text)}`} download={template.name} className={plainBtn}><Download aria-hidden /> Download a template</a>
          {!saved && <label className={`${rows ? plainBtn : mainBtn} cursor-pointer focus-within:ring-2 focus-within:ring-brand/40`}>{pending ? "Working…" : rows ? "Choose another file" : "Choose a .csv or .xlsx file"}<input type="file" accept=".csv,.xlsx" disabled={pending} className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = "" }} /></label>}
        </div>
        {state && (
          <div role="status" className={`rounded-xl p-3 ${state.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>
            <p className="font-semibold">{state.text}</p>
            {state.errors.length > 0 && <ul className="mt-2 max-h-48 list-disc space-y-0.5 overflow-auto pl-5 text-[13px]">{state.errors.slice(0, 100).map((e) => <li key={`${e.row}-${e.message}`}>Row {e.row}: {e.message}</li>)}</ul>}
          </div>
        )}
        {state?.ok && state.lines.length > 0 && <div className="max-h-80 overflow-auto rounded-xl border border-line">{table(state.lines)}</div>}
        <div className="flex gap-2">
          {rows && !saved && <button type="button" disabled={pending} onClick={() => start(() => run(rows, false))} className={mainBtn}>{pending ? "Saving…" : saveLabel(rows.length)}</button>}
          <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Close</button>
        </div>
      </div>
    </Panel>
  )
}
