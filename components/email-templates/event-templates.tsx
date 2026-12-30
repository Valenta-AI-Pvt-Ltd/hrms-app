"use client"

import { useCallback, useState } from "react"
import { CirclePlay, Copy, Eye, Loader2, Paintbrush, Plus, RotateCcw, Trash2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { PreviewWindow } from "@/components/email-builder/preview"
import { fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { EMAIL_EVENTS } from "@/lib/email-templates"
import { cn } from "@/lib/utils"
import { createDesignAction, deleteDesignAction, duplicateDesignAction, originalAgainAction, previewAction, publishFromListAction } from "@/server/actions/email-templates"
import type { DesignRow, EventRow } from "@/server/email-templates"

const pill = "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
const small = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-ink hover:bg-page hover:text-brand disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4"
const STATUS: Record<DesignRow["status"], [string, string]> = {
  used: ["In use", "bg-emerald-50 text-emerald-800"], changed: ["In use, changes not published", "bg-amber-50 text-amber-900"], published: ["Not in use", "bg-page text-muted"], draft: ["Draft", "bg-page text-muted"],
}

/** The builder shows pictures from other sites, which only its own page load allows: so no client-side navigation. */
const builderUrl = (orgSlug: string, event: string, id: string) => `/${orgSlug}/settings/email-templates/${event}/${id}`

/** The app's own version of an email and the company's templates for it. */
export function EventTemplates({ orgSlug, row }: { orgSlug: string; row: EventRow }) {
  const { pending, message, run } = useRun()
  const display = useDisplay()
  const [preview, setPreview] = useState(false)
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState<DesignRow | null>(null)
  const close = useCallback(() => setPreview(false), [])
  const original = !row.designs.some((d) => d.status === "used" || d.status === "changed")

  return (
    <div className="space-y-2">
      <ul className="divide-y divide-line rounded-xl border border-line">
        {row.designs.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-52 flex-1">
              <p className="flex flex-wrap items-center gap-2"><a href={builderUrl(orgSlug, row.key, d.id)} className="break-words text-sm font-semibold text-ink hover:text-brand hover:underline">{d.name}</a><span className={cn(pill, STATUS[d.status][1])}>{STATUS[d.status][0]}</span></p>
              {d.description && <p className="mt-0.5 break-words text-[13px] text-muted">{d.description}</p>}
              <p className="mt-0.5 text-xs text-muted">Updated {display.dateTime(d.updatedAt)} by {d.updatedBy}</p>
            </div>
            <div className="flex flex-wrap items-center gap-0.5">
              <a href={builderUrl(orgSlug, row.key, d.id)} className={small}><Paintbrush aria-hidden /> Edit</a>
              {d.status !== "used" && <button type="button" disabled={pending} onClick={() => run(() => publishFromListAction(orgSlug, d.id))} className={small}><CirclePlay aria-hidden /> {d.status === "changed" ? "Publish changes" : "Publish"}</button>}
              <button type="button" disabled={pending} title="Duplicate" aria-label={`Duplicate ${d.name}`} onClick={() => run(() => duplicateDesignAction(orgSlug, d.id))} className={small}><Copy aria-hidden /></button>
              <button type="button" disabled={pending} title="Delete" aria-label={`Delete ${d.name}`} onClick={() => setDeleting(d)} className={cn(small, "hover:text-red-600")}><Trash2 aria-hidden /></button>
            </div>
          </li>
        ))}
        <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="min-w-52 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">Original {original && <span className={cn(pill, STATUS.used[1])}>In use</span>}</p>
            <p className="mt-0.5 text-xs text-muted">Comes with the app and cannot be changed. Make your own from it.</p>
          </div>
          <div className="flex flex-wrap items-center gap-0.5">
            <button type="button" onClick={() => setPreview(true)} className={small}><Eye aria-hidden /> Preview</button>
            {!original && <button type="button" disabled={pending} onClick={() => run(() => originalAgainAction(orgSlug, row.key))} className={small}><RotateCcw aria-hidden /> Use the original</button>}
          </div>
        </li>
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setAdding(true)} className={cn(plainBtn, "h-8")}><Plus aria-hidden /> New template</button>
        <RunMessage message={message} />
      </div>
      {preview && <PreviewWindow title="Original" load={() => previewAction(orgSlug, row.key)} onClose={close} />}
      {adding && <NewTemplate orgSlug={orgSlug} rows={[row]} event={row.key} onClose={() => setAdding(false)} />}
      {deleting && (
        <Panel title={`Delete ${deleting.name}?`} busy={pending} onClose={() => setDeleting(null)}>
          <p className="text-sm text-muted">{deleting.status === "used" || deleting.status === "changed" ? "It is in use. After deleting it, the original email is sent again. " : ""}This cannot be undone.</p>
          <div className="mt-5 flex gap-2.5">
            <button type="button" disabled={pending} onClick={() => run(() => deleteDesignAction(orgSlug, deleting.id), () => setDeleting(null))} className={cn(mainBtn, "bg-red-600 hover:bg-red-700")}><Trash2 aria-hidden /> {pending ? "Deleting…" : "Delete"}</button>
            <button type="button" disabled={pending} onClick={() => setDeleting(null)} className={plainBtn}>Cancel</button>
          </div>
        </Panel>
      )}
    </div>
  )
}

/** The main button of the list: any email can be chosen. */
export function NewTemplateButton({ orgSlug, rows }: { orgSlug: string; rows: EventRow[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={mainBtn}><Plus aria-hidden /> New template</button>
      {open && <NewTemplate orgSlug={orgSlug} rows={rows} event={rows[0].key} onClose={() => setOpen(false)} />}
    </>
  )
}

function NewTemplate({ orgSlug, rows, event: first, onClose }: { orgSlug: string; rows: EventRow[]; event: string; onClose: () => void }) {
  const [event, setEvent] = useState(first)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [from, setFrom] = useState("original")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const info = EMAIL_EVENTS.find((e) => e.key === event)!
  const create = async () => {
    setBusy(true)
    setError("")
    const r = await createDesignAction(orgSlug, { event, name, description, from }).catch(() => ({ ok: false as const, message: "Not created. Check your connection and try again." }))
    if (r.ok) return window.location.assign(builderUrl(orgSlug, event, r.data))
    setError(r.message)
    setBusy(false)
  }
  return (
    <Panel title="New template" busy={busy} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void create() }}>
        <label className="block text-[13px] font-semibold text-ink">
          Email<RequiredMark />
          <select value={event} disabled={rows.length === 1} onChange={(e) => { setEvent(e.target.value); setFrom("original") }} className={fieldCls}>
            {[...new Set(EMAIL_EVENTS.map((e) => e.group))].map((g) => <optgroup key={g} label={g}>{EMAIL_EVENTS.filter((e) => e.group === g).map((e) => <option key={e.key} value={e.key}>{e.title}</option>)}</optgroup>)}
          </select>
          <span className="mt-1.5 block text-xs font-normal text-muted">Sent when: {info.when}</span>
        </label>
        <label className="block text-[13px] font-semibold text-ink">Name<RequiredMark /><input autoFocus required value={name} maxLength={100} placeholder={`${info.title}, our design`} onChange={(e) => setName(e.target.value)} className={fieldCls} /></label>
        <label className="block text-[13px] font-semibold text-ink">Description<input value={description} maxLength={300} placeholder="What this version is for" onChange={(e) => setDescription(e.target.value)} className={fieldCls} /></label>
        <label className="block text-[13px] font-semibold text-ink">
          Start from
          <select value={from} onChange={(e) => setFrom(e.target.value)} className={fieldCls}>
            <option value="original">The original email</option>
            <option value="blank">An empty email</option>
            {rows.find((r) => r.key === event)?.designs.map((d) => <option key={d.id} value={d.id}>A copy of {d.name}</option>)}
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2.5">
          <button type="submit" disabled={busy || !name.trim()} className={mainBtn}>{busy && <Loader2 className="animate-spin" aria-hidden />} {busy ? "Opening…" : "Create and design"}</button>
          <button type="button" disabled={busy} onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </form>
    </Panel>
  )
}
