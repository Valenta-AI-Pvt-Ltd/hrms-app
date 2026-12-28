"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState } from "react"
import { Check, Loader2, Upload } from "lucide-react"
import { fieldCls } from "@/components/it-assets/panel"
import { saveResponsesAction } from "@/server/actions/joiner-form"
import type { FormView } from "@/server/joiner-form"
import { cn } from "@/lib/utils"

type Custom = FormView["custom"]
type Section = Custom["sections"][number]
type Field = Section["fields"][number]

/** What the candidate has saved for each field, kept by the wizard so it survives moving between steps. */
export type Answers = Record<string, { value: string; fileName: string | null }>
type OnAnswer = (key: string, a: Partial<Answers[string]>) => void

/** The answers as the page loaded them. */
export const answersOf = (sections: Section[]): Answers =>
  Object.fromEntries(sections.flatMap((s) => s.fields.map((f) => [f.key, { value: f.value, fileName: f.fileName }])))

/** The fields of one extra section, laid out in a two-column grid. Each field autosaves on its own. */
export function SectionFields({ sec, answers, onAnswer }: { sec: Section; answers: Answers; onAnswer: OnAnswer }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {sec.fields.map((f) => <FieldInput key={f.key} field={f} answer={answers[f.key]} onAnswer={onAnswer} />)}
    </div>
  )
}

/** Whether every required field in a section has a saved answer. A checkbox needs at least one ticked. */
export function sectionComplete(sec: Section, answers: Answers): boolean {
  return sec.fields.every((f) => {
    if (!f.required) return true
    const a = answers[f.key]
    if (f.type === "FILE") return !!a?.fileName
    if (f.type === "CHECKBOX") return safeArray(a?.value ?? "").length > 0
    return !!a?.value?.trim()
  })
}

function Label({ field, children, wide }: { field: Field; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={cn("block text-[13px] font-semibold text-ink", wide && "sm:col-span-2")}>
      {field.label}{field.required && <RequiredMark />}
      {children}
      {field.help && <span className="mt-1 block text-xs font-normal text-muted">{field.help}</span>}
    </label>
  )
}

function FieldInput({ field, answer, onAnswer }: { field: Field; answer: Answers[string] | undefined; onAnswer: OnAnswer }) {
  // Start from the last saved answer, not the page-load value, so going back never shows an empty field
  const stored = answer?.value ?? field.value
  const [value, setValue] = useState<string>(field.type === "CHECKBOX" ? stored || "[]" : stored)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (v: string) => {
    if (v === stored) return // nothing changed: never write over the saved answer
    setSaved(false)
    setError(null)
    const res: { ok: boolean; message?: string } = await saveResponsesAction([{ key: field.key, value: v }]).catch(() => ({ ok: false, message: "Could not save. Check your connection." }))
    if (res.ok) { setSaved(true); onAnswer(field.key, { value: v }) }
    else setError(res.message ?? "Could not save")
  }

  if (field.type === "FILE") return <FileField field={field} fileName={answer?.fileName ?? field.fileName} onAnswer={onAnswer} />

  if (field.type === "TEXTAREA") {
    return (
      <Label field={field} wide>
        <textarea value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => save(value)} rows={3} className={cn(fieldCls, "h-auto py-2")} />
        <Saved on={saved} error={error} />
      </Label>
    )
  }

  if (field.type === "DROPDOWN") {
    return (
      <Label field={field}>
        <select value={value} onChange={(e) => { setValue(e.target.value); save(e.target.value) }} className={fieldCls}>
          <option value="">Choose…</option>
          {field.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <Saved on={saved} error={error} />
      </Label>
    )
  }

  if (field.type === "RADIO") {
    return (
      <Label field={field} wide>
        <div className="mt-1 flex flex-wrap gap-3">
          {field.options.map((o) => (
            <label key={o} className="inline-flex items-center gap-1.5 text-sm font-normal text-ink">
              <input type="radio" name={field.key} checked={value === o} onChange={() => { setValue(o); save(o) }} className="h-4 w-4" /> {o}
            </label>
          ))}
        </div>
        <Saved on={saved} error={error} />
      </Label>
    )
  }

  if (field.type === "CHECKBOX") {
    const selected: string[] = safeArray(value)
    const toggle = (o: string) => {
      const next = selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o]
      const v = JSON.stringify(next)
      setValue(v); save(v)
    }
    return (
      <Label field={field} wide>
        <div className="mt-1 flex flex-wrap gap-3">
          {field.options.map((o) => (
            <label key={o} className="inline-flex items-center gap-1.5 text-sm font-normal text-ink">
              <input type="checkbox" checked={selected.includes(o)} onChange={() => toggle(o)} className="h-4 w-4 rounded" /> {o}
            </label>
          ))}
        </div>
        <Saved on={saved} error={error} />
      </Label>
    )
  }

  const inputType = field.type === "DATE" ? "date" : field.type === "NUMBER" ? "number" : field.type === "EMAIL" ? "email" : "text"
  return (
    <Label field={field}>
      <input type={inputType} value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => save(value)} className={fieldCls} />
      <Saved on={saved} error={error} />
    </Label>
  )
}

function FileField({ field, fileName, onAnswer }: { field: Field; fileName: string | null; onAnswer: OnAnswer }) {
  const [name, setName] = useState<string | null>(fileName)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function upload(file: File) {
    setErr(null); setBusy(true)
    try {
      const body = new FormData()
      body.set("field", field.key); body.set("file", file)
      const res = await fetch("/api/onboard/upload", { method: "POST", body })
      const json = await res.json().catch(() => ({ ok: false }))
      if (!res.ok || !json.ok) setErr(json.message ?? "Upload failed")
      else { setName(file.name); onAnswer(field.key, { fileName: file.name }) }
    } catch {
      setErr("Upload failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sm:col-span-2 rounded-xl border border-line px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="block text-[13px] font-semibold text-ink">{field.label}{field.required && <RequiredMark />}</span>
          <span className="block truncate text-xs text-muted">{name ? name : "Not uploaded"}{field.help ? ` · ${field.help}` : ""}</span>
        </div>
        <label className="inline-flex flex-shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-gray-300 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-page">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Upload className="h-3.5 w-3.5" aria-hidden />}
          {name ? "Replace" : "Upload"}
          <input type="file" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = "" }} />
        </label>
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  )
}

function Saved({ on, error }: { on: boolean; error?: string | null }) {
  if (error) return <span role="alert" className="mt-1 block text-xs font-normal text-red-600">{error}</span>
  if (!on) return null
  return <span className="mt-1 inline-flex items-center gap-1 text-xs font-normal text-emerald-700"><Check className="h-3 w-3" aria-hidden /> Saved</span>
}

function safeArray(v: string): string[] {
  try { const a = JSON.parse(v); return Array.isArray(a) ? a.map(String) : [] } catch { return [] }
}
