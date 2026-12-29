"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowLeft, Check, CircleAlert, Download, Eye, Loader2, MoreHorizontal, Send, Upload, X } from "lucide-react"
import { mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { designSchema, MAX_DESIGN_CHARS } from "@/lib/email-builder/design"
import { rowOf } from "@/lib/email-builder/edit"
import { eventOf, MAX_SUBJECT } from "@/lib/email-templates"
import { cn } from "@/lib/utils"
import { previewAction, publishDesignAction, saveDraftAction, sendTestAction } from "@/server/actions/email-templates"
import type { OpenDesign, Preview } from "@/server/email-templates"
import { Canvas } from "./canvas"
import { Elements } from "./elements"
import { DeviceSwitch, PreviewWindow, Problems } from "./preview"
import { Properties } from "./properties"
import { BuilderContext, createBuilder, useBuilder, useBuilderStore } from "./store"
import { Toolbar } from "./toolbar"
import { Popover, tool } from "./ui"
import { VariableInput } from "./variables"

export function EmailBuilder({ orgSlug, open }: { orgSlug: string; open: OpenDesign }) {
  const [store] = useState(() => createBuilder({ name: open.name, description: open.description, subject: open.subject, design: open.design, event: eventOf(open.event)!, company: open.company }))
  return <BuilderContext value={store}><Shell orgSlug={orgSlug} open={open} /></BuilderContext>
}

const LOST = "Not saved. Check your connection."
const PANES = [["add", "Add"], ["email", "Email"], ["options", "Options"]] as const

/** Saves a moment after each change. One save at a time, each with the number of the version it is based on. */
function useAutosave(orgSlug: string, id: string, startRev: number) {
  const store = useBuilderStore()
  const seq = useBuilder((s) => s.seq)
  const [savedSeq, setSavedSeq] = useState(0)
  const [error, setError] = useState("")
  const at = useRef({ rev: startRev, seq: 0, busy: null as Promise<boolean> | null })

  const save = useCallback(async (): Promise<boolean> => {
    const now = at.current
    while (now.busy) await now.busy
    const s = store.getState()
    if (s.seq === now.seq) return true
    now.busy = (async () => {
      const r = await saveDraftAction(orgSlug, id, { name: s.name, description: s.description, subject: s.subject, design: s.design, rev: now.rev }).catch(() => ({ ok: false as const, message: LOST }))
      if (r.ok) {
        now.rev = r.data
        now.seq = s.seq
        setSavedSeq(s.seq)
      }
      setError(r.ok ? "" : r.message)
      return r.ok
    })()
    const ok = await now.busy
    now.busy = null
    return ok
  }, [store, orgSlug, id])

  const dirty = seq !== savedSeq
  useEffect(() => {
    if (!dirty) return
    const t = setTimeout(save, 1500)
    // Asks the store, because the page may be left before React shows that the save is done
    const warn = (e: BeforeUnloadEvent) => { if (store.getState().seq !== at.current.seq) e.preventDefault() }
    window.addEventListener("beforeunload", warn)
    return () => { clearTimeout(t); window.removeEventListener("beforeunload", warn) }
  }, [seq, dirty, save, store])
  return { save, dirty, error, rev: () => at.current.rev }
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))

function Shell({ orgSlug, open }: { orgSlug: string; open: OpenDesign }) {
  const store = useBuilderStore()
  const event = useBuilder((s) => s.event)
  const name = useBuilder((s) => s.name)
  const subject = useBuilder((s) => s.subject)
  const mobile = useBuilder((s) => s.mobile)
  const selected = useBuilder((s) => s.selected)
  const seq = useBuilder((s) => s.seq)
  const note = useBuilder((s) => s.note)
  const { save, dirty, error, rev } = useAutosave(orgSlug, open.id, open.rev)
  const [status, setStatus] = useState({ is: open.status, seq: 0 })
  const [pane, setPane] = useState<(typeof PANES)[number][0]>("email") // on small screens only
  const [busy, setBusy] = useState<"" | "test" | "check" | "publish">("")
  const [preview, setPreview] = useState(false)
  const [publish, setPublish] = useState<Preview | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const say = useCallback((ok: boolean, text: string) => store.getState().set({ note: { ok, text } }), [store])

  useEffect(() => {
    if (!note?.ok) return
    const t = setTimeout(() => store.getState().set({ note: null }), 5000)
    return () => clearTimeout(t)
  }, [note, store])

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const s = store.getState()
      const k = e.key.toLowerCase()
      const field = typing(e.target) && !(e.target as HTMLElement).isContentEditable
      if (document.querySelector("dialog[open], [aria-modal=true], [data-variable-menu]")) return
      if ((e.ctrlKey || e.metaKey) && k === "s") { e.preventDefault(); void save() }
      // A text field keeps its own undo
      else if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y") && !field) {
        e.preventDefault()
        e.stopPropagation()
        if (k === "y" || e.shiftKey) s.redo()
        else s.undo()
      } else if ((k === "delete" || k === "backspace") && s.selected && !typing(e.target)) { e.preventDefault(); s.remove(s.selected) }
      else if (k === "escape" && s.selected) { s.set({ selected: null }); (document.activeElement as HTMLElement | null)?.blur() }
    }
    // A picture dropped beside a field must not replace the page
    const files = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault() }
    window.addEventListener("keydown", keys, true)
    window.addEventListener("dragover", files)
    window.addEventListener("drop", files)
    return () => { window.removeEventListener("keydown", keys, true); window.removeEventListener("dragover", files); window.removeEventListener("drop", files) }
  }, [store, save])

  const now = () => { const s = store.getState(); return { subject: s.subject, design: s.design } }
  const show = (id: string) => {
    if (rowOf(store.getState().design, id)) store.getState().set({ selected: id })
    setPane("email")
    setPreview(false)
    setPublish(null)
    requestAnimationFrame(() => document.querySelector(`[data-block="${id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }))
  }
  const test = async () => {
    setBusy("test")
    const r = await sendTestAction(orgSlug, event.key, now()).catch(() => ({ ok: false as const, message: "The test was not sent. Check your connection." }))
    say(r.ok, r.ok ? r.data : r.message)
    setBusy("")
  }
  const askPublish = async () => {
    setBusy("check")
    if (await save()) {
      const r = await previewAction(orgSlug, event.key, now()).catch(() => ({ ok: false as const, message: LOST }))
      if (r.ok) setPublish(r.data)
      else say(false, r.message)
    } else say(false, "Save the template first. Your last change is not saved.")
    setBusy("")
  }
  const doPublish = async () => {
    setBusy("publish")
    const saved = await save()
    const at = store.getState().seq
    const r = saved ? await publishDesignAction(orgSlug, open.id, rev()).catch(() => ({ ok: false as const, message: LOST })) : { ok: false as const, message: LOST }
    if (r.ok) setStatus({ is: "used", seq: at })
    say(r.ok, r.ok ? r.data : r.message)
    setPublish(null)
    setBusy("")
  }
  const exportFile = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ kind: "hrms-email", event: event.key, ...now() }, null, 2)], { type: "application/json" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `${name.trim().replace(/[^\w-]+/g, "-").toLowerCase() || "email"}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const importFile = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > MAX_DESIGN_CHARS * 3) throw new Error("The file is too large")
      const data = JSON.parse(await file.text())
      const d = designSchema.safeParse(data?.kind === "hrms-email" ? data.design : null)
      if (!d.success) throw new Error("This is not an email design that was exported here")
      store.getState().load(d.data, typeof data.subject === "string" ? data.subject.slice(0, MAX_SUBJECT) : undefined)
      say(true, data.event === event.key ? "Imported. Undo brings the old design back." : "Imported from another email. Check the variables in the preview.")
    } catch (e) {
      say(false, e instanceof SyntaxError ? "This file is not a JSON file" : e instanceof Error ? e.message : "The file could not be read")
    }
  }
  const edited = status.seq !== seq
  const pill = status.is === "draft" ? ["Draft", "bg-page text-muted"] : status.is === "published" ? ["Not in use", "bg-page text-muted"] : status.is === "used" && !edited ? ["In use", "bg-emerald-50 text-emerald-800"] : ["In use, changes not published", "bg-amber-50 text-amber-900"]
  const back = `/${orgSlug}/settings/email-templates`

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-page text-ink">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-white px-3 py-2">
        <a href={back} title="Back to all email templates" onClick={async (e) => { e.preventDefault(); await save(); window.location.assign(back) }} className={cn(tool, "font-medium")}><ArrowLeft aria-hidden /><span className="hidden sm:inline">Back</span></a>
        <div className="mr-auto min-w-0">
          <div className="flex items-center gap-2"><h1 className="max-w-60 truncate text-[15px] font-semibold">{name || "No name"}</h1><span className={cn("hidden whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold sm:inline", pill[1])}>{pill[0]}</span></div>
          <p role="status" className="flex items-center gap-1 text-xs text-muted">
            {error && dirty ? <><CircleAlert className="h-3.5 w-3.5 text-red-600" aria-hidden /><span className="text-red-600">{error}</span><button type="button" onClick={() => void save()} className="font-semibold text-brand hover:underline">Try again</button></>
              : dirty ? <><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Saving…</> : <><Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> All changes saved</>}
          </p>
        </div>
        <DeviceSwitch mobile={mobile} onChange={(m) => store.getState().set({ mobile: m })} />
        <Popover title="More" icon={<MoreHorizontal aria-hidden />}>
          {(close) => (
            <>
              <button type="button" onClick={() => { exportFile(); close() }} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-page"><Download className="h-4 w-4" aria-hidden /> Export design to a file</button>
              <button type="button" onClick={() => { fileRef.current?.click(); close() }} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-page"><Upload className="h-4 w-4" aria-hidden /> Import design from a file</button>
            </>
          )}
        </Popover>
        <input ref={fileRef} type="file" hidden accept="application/json,.json" aria-label="Import design" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = "" }} />
        <button type="button" onClick={() => setPreview(true)} className={plainBtn}><Eye aria-hidden /> Preview</button>
        <button type="button" disabled={!!busy || !open.mailOn} title={open.mailOn ? `Sends it to ${open.myEmail}` : "Email is not set up on the server"} onClick={test} className={cn(plainBtn, "hidden md:inline-flex")}>{busy === "test" ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} Send test</button>
        <button type="button" disabled={!!busy} onClick={askPublish} className={mainBtn}>{busy === "check" && <Loader2 className="animate-spin" aria-hidden />} Publish</button>
      </header>

      <nav aria-label="Parts of the editor" className="flex border-b border-line bg-white lg:hidden">
        {PANES.map(([k, t]) => <button key={k} type="button" aria-pressed={pane === k} onClick={() => setPane(k)} className="flex-1 border-b-2 border-transparent py-2 text-[13px] font-semibold text-muted aria-pressed:border-brand aria-pressed:text-brand">{t}</button>)}
      </nav>

      <div className="flex min-h-0 flex-1">
        <aside aria-label="Add content" className={cn("w-full overflow-y-auto border-r border-line bg-white [scrollbar-width:thin] lg:block lg:w-60", pane !== "add" && "hidden")}><Elements onAdded={() => setPane("email")} /></aside>
        <div className={cn("min-w-0 flex-1 flex-col lg:flex", pane === "email" ? "flex" : "hidden")}>
          <Toolbar />
          <div className="flex items-center gap-2 border-b border-line bg-white px-4 py-2">
            <span className="text-[13px] font-semibold">Subject</span>
            <VariableInput label="Subject" value={subject} max={MAX_SUBJECT} placeholder="What people see in their inbox. Type @ to add a variable." onChange={(v) => store.getState().write({ subject: v })} />
          </div>
          <div className="min-h-0 flex-1 overflow-auto [scrollbar-width:thin]"><Canvas /></div>
        </div>
        <aside aria-label="Options" className={cn("w-full overflow-y-auto border-l border-line bg-white [scrollbar-width:thin] lg:block lg:w-80", pane !== "options" && "hidden")}>
          {selected && <button type="button" onClick={() => store.getState().set({ selected: null })} className="flex w-full items-center gap-1.5 border-b border-line px-4 py-2 text-xs font-medium text-brand hover:bg-page"><ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Email settings</button>}
          <Properties />
        </aside>
      </div>

      {note && (
        <div role={note.ok ? "status" : "alert"} className={cn("fixed bottom-5 left-1/2 z-[90] flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl", note.ok ? "bg-ink" : "bg-red-600")}>
          {note.ok ? <Check className="h-4 w-4 flex-shrink-0" aria-hidden /> : <CircleAlert className="h-4 w-4 flex-shrink-0" aria-hidden />} {note.text}
          <button type="button" aria-label="Close message" onClick={() => store.getState().set({ note: null })}><X className="h-4 w-4" aria-hidden /></button>
        </div>
      )}
      {preview && (
        <PreviewWindow title="Preview" load={() => previewAction(orgSlug, event.key, now())} onProblem={show} onClose={() => setPreview(false)}>
          <button type="button" disabled={!!busy || !open.mailOn} title={open.mailOn ? `Sends it to ${open.myEmail}` : "Email is not set up on the server"} onClick={test} className={plainBtn}>{busy === "test" ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} Send test</button>
        </PreviewWindow>
      )}
      {publish && (
        <Panel title={publish.errors.length ? "Not ready to publish" : "Publish this template?"} busy={busy === "publish"} onClose={() => setPublish(null)}>
          <div className="space-y-4 text-sm">
            <p className="text-muted">{publish.errors.length ? "Fix these first. Your draft is saved." : <>From now on it is sent when: <b className="font-semibold text-ink">{event.when}</b></>}</p>
            <div className="overflow-hidden rounded-xl border border-line [&>*]:border-0"><Problems errors={publish.errors} warnings={publish.warnings} onPick={show} /></div>
            {!open.enabled && !publish.errors.length && <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-amber-900">This email is switched off, so nothing is sent until you switch it on under Recipients.</p>}
            <div className="flex gap-2.5">
              {publish.errors.length === 0 && <button type="button" disabled={busy === "publish"} onClick={doPublish} className={mainBtn}>{busy === "publish" ? "Publishing…" : "Publish"}</button>}
              <button type="button" disabled={busy === "publish"} onClick={() => setPublish(null)} className={plainBtn}>{publish.errors.length ? "Close" : "Cancel"}</button>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}
