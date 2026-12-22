"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Download, Upload } from "lucide-react"
import { mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { importGeneral } from "@/server/actions/allocations-exits"

const barBtn = "inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page sm:flex-none"
const MAX_FILE_BYTES = 5 * 1024 * 1024
const MAX_ROWS = 1000

const key = (h: unknown) => String(h ?? "").toLowerCase().replace(/[^a-z]/g, "")

function cellText(v: unknown): string {
  if (v === null || v === undefined) return ""
  // Add 12 hours so the calendar day is right whichever time zone the date was read in
  if (v instanceof Date) return new Date(v.getTime() + 12 * 3600000).toISOString().slice(0, 10)
  return String(v).trim()
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += c
    } else if (c === '"') quoted = true
    else if (c === ",") { row.push(cell); cell = "" }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++
      row.push(cell); rows.push(row); row = []; cell = ""
    } else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

type Result = { ok: boolean; text: string; errors: { row: number; message: string }[] }

/** Import from a CSV or Excel file. The first row names the columns; `template` is a file to start from. */
export function ImportButton({ orgSlug, list, title, template, about }: { orgSlug: string; list: "allocations" | "exits"; title: string; template: string; about: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={barBtn}>
        <Upload className="h-4 w-4" aria-hidden /> Import
      </button>
      {open && <ImportPanel orgSlug={orgSlug} list={list} title={title} template={template} about={about} onClose={() => setOpen(false)} />}
    </>
  )
}

function ImportPanel({ orgSlug, list, title, template, about, onClose }: { orgSlug: string; list: "allocations" | "exits"; title: string; template: string; about: React.ReactNode; onClose: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [result, setResult] = useState<Result | null>(null)

  async function read(file: File): Promise<Record<string, string>[] | string> {
    if (file.size > MAX_FILE_BYTES) return "That file is larger than 5 MB"
    let grid: unknown[][]
    if (file.name.toLowerCase().endsWith(".csv")) grid = parseCsv((await file.text()).replace(/^﻿/, ""))
    else {
      const { default: readXlsxFile } = await import("read-excel-file")
      grid = await readXlsxFile(file)
    }
    const head = (grid[0] ?? []).map(key)
    const rows = grid
      .slice(1)
      .filter((r) => r.some((c) => cellText(c)))
      .map((r) => Object.fromEntries(head.map((h, i) => [h, cellText(r[i]).slice(0, 2000)]).filter(([h]) => h)))
    if (!rows.length) return "The file has no rows under the first line"
    if (rows.length > MAX_ROWS) return `The file has ${rows.length} rows. Import up to ${MAX_ROWS} at a time.`
    return rows
  }

  const pick = (file: File | undefined) => {
    if (!file) return
    setResult(null)
    start(async () => {
      const rows = await read(file).catch(() => "This file could not be read. Save it as .csv or .xlsx and try again.")
      if (typeof rows === "string") return setResult({ ok: false, text: rows, errors: [] })
      const r = await importGeneral(orgSlug, list, rows).catch(() => ({ ok: false, message: "Could not reach the server. Try again.", errors: [] }))
      setResult({ ok: r.ok, text: r.message ?? "", errors: r.errors ?? [] })
      if (r.ok) router.refresh()
    })
  }

  return (
    <Panel title={title} busy={pending} onClose={onClose}>
      <div className="space-y-4 text-sm text-ink">
        <div className="text-[13px] text-muted">{about}</div>
        <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`} download={`${list}-template.csv`} className={plainBtn}>
          <Download className="h-4 w-4" aria-hidden /> Download a template
        </a>
        <label className={`${mainBtn} cursor-pointer`}>
          {pending ? "Importing…" : "Choose a .csv or .xlsx file"}
          <input type="file" accept=".csv,.xlsx" disabled={pending} className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = "" }} />
        </label>
        {result && (
          <div role="status" className={result.ok ? "rounded-lg bg-emerald-50 p-3 text-emerald-900" : "rounded-lg bg-red-50 p-3 text-red-800"}>
            <p className="font-semibold">{result.text}</p>
            {result.errors.length > 0 && (
              <ul className="mt-2 max-h-48 list-disc space-y-0.5 overflow-auto pl-5 text-[13px]">
                {result.errors.slice(0, 100).map((e) => <li key={`${e.row}-${e.message}`}>Row {e.row}: {e.message}</li>)}
              </ul>
            )}
          </div>
        )}
        <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Close</button>
      </div>
    </Panel>
  )
}
