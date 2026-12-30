"use client"

import { useEffect, useRef, useState } from "react"
import { CirclePlay, Copy, Loader2, Paintbrush, Plus, RotateCcw, Trash2 } from "lucide-react"
import { useDisplay } from "@/components/display-provider"
import { DeviceSwitch } from "@/components/email-builder/preview"
import { fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RequiredMark } from "@/components/ui/required-mark"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { EMAIL_EVENTS } from "@/lib/email-templates"
import { cn } from "@/lib/utils"
import { createDesignAction, deleteDesignAction, duplicateDesignAction, originalAgainAction, publishFromListAction } from "@/server/actions/email-templates"
import type { DesignRow, EventRow, Picture } from "@/server/email-templates"

const pill = "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
const small = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-ink hover:bg-page hover:text-brand disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4"
const STATUS: Record<DesignRow["status"], [string, string]> = {
  used: ["In use", "bg-emerald-50 text-emerald-800"], changed: ["In use, changes not published", "bg-amber-50 text-amber-900"], published: ["Not in use", "bg-page text-muted"], draft: ["Draft", "bg-page text-muted"],
}

/** The builder shows pictures from other sites, which only its own page load allows: so no client-side navigation. */
const builderUrl = (orgSlug: string, event: string, id: string) => `/${orgSlug}/settings/email-templates/${event}/${id}`

type Tile = { id: string; name: string; description: string; status: DesignRow["status"] | "original"; inUse: boolean; updated: string }

/** How wide an element is, kept up to date. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return [ref, width] as const
}

/** A small picture of the email: the real HTML at a computer's width, scaled to the card, with nothing to click inside. */
function Thumb({ html, title }: { html: string; title: string }) {
  const [ref, width] = useWidth<HTMLSpanElement>()
  const scale = width ? width / 640 : 0.42
  return (
    <span ref={ref} className="relative block h-[150px] overflow-hidden rounded-lg border border-line bg-[#f8fafb]">
      {html ? <iframe title={`Picture of ${title}`} aria-hidden tabIndex={-1} sandbox="" srcDoc={html} style={{ transform: `scale(${scale})` }} className="pointer-events-none absolute left-0 top-0 h-[900px] w-[640px] origin-top-left bg-white" />
        : <span className="flex h-full items-center justify-center px-4 text-center text-xs text-muted">This template cannot be shown. Open it to fix it.</span>}
    </span>
  )
}

const DESK = 720, PHONE = 375, TALL = 720

/**
 * The email as it looks on a computer or a phone. Each is drawn at its real width, then scaled down to fit:
 * otherwise, in a narrow column, the two would look the same.
 */
function DevicePreview({ html, title, mobile }: { html: string; title: string; mobile: boolean }) {
  const [box, room] = useWidth<HTMLDivElement>()
  const frame = mobile ? PHONE + 20 : DESK // the phone's frame adds 10px a side
  const scale = room ? Math.min(1, room / frame) : 1
  // As tall as the email itself, so there is no empty space under it; a phone is never shorter than a phone.
  // It starts at the least height and grows: a page is never measured shorter than its frame.
  const least = mobile ? 640 : 360
  const [tall, setTall] = useState(least)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const fit = () => {
    const doc = frameRef.current?.contentDocument
    if (!doc || doc.readyState !== "complete") return
    const h = doc.documentElement.scrollHeight
    setTall(h ? Math.max(least, Math.min(h, 2400)) : TALL)
  }
  // The frame can finish loading before React listens for it, so look once it is on the page too.
  useEffect(fit)
  // allow-same-origin only lets this page read the email's height; scripts in the email still never run.
  const page = <iframe title={title} ref={frameRef} sandbox="allow-same-origin" onLoad={fit} srcDoc={html.replace("</head>", "<style>a{pointer-events:none}</style></head>")} style={{ width: mobile ? PHONE : DESK, height: tall }} className="block bg-white" />
  return (
    <div ref={box} className="flex justify-center px-4 py-5">
      <div style={{ width: frame * scale, height: (tall + (mobile ? 20 : 0)) * scale }}>
        <div style={{ width: frame, transform: `scale(${scale})`, transformOrigin: "top left" }}>
          {mobile ? <div className="overflow-hidden rounded-[2rem] border-[10px] border-ink bg-ink shadow-lg">{page}</div> : <div className="overflow-hidden rounded-lg border border-line shadow-sm">{page}</div>}
        </div>
      </div>
    </div>
  )
}

/**
 * The original and the company's templates of one email as pictures. The one picked is shown large,
 * with what can be done with it. The one in use is picked first.
 */
export function TemplateGallery({ orgSlug, row, pictures }: { orgSlug: string; row: EventRow; pictures: Picture[] }) {
  const { pending, message, run } = useRun()
  const display = useDisplay()
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState<DesignRow | null>(null)
  const [mobile, setMobile] = useState(false)
  const originalInUse = !row.designs.some((d) => d.status === "used" || d.status === "changed")
  const tiles: Tile[] = [
    ...row.designs.map((d) => ({ id: d.id, name: d.name, description: d.description, status: d.status, inUse: d.status === "used" || d.status === "changed", updated: `Updated ${display.dateTime(d.updatedAt)} by ${d.updatedBy}` })),
    { id: "original", name: "Original", description: "Comes with the app and cannot be changed. Make your own from it.", status: "original", inUse: originalInUse, updated: "" },
  ]
  const [picked, setPicked] = useState(() => tiles.find((t) => t.inUse)?.id ?? "original")
  const tile = tiles.find((t) => t.id === picked) ?? tiles[tiles.length - 1]
  const design = row.designs.find((d) => d.id === tile.id)
  const pic = pictures.find((p) => p.id === tile.id)
  const badge = (t: Tile) => (t.status === "original" ? (t.inUse ? STATUS.used : null) : STATUS[t.status])

  return (
    <section aria-label="Templates" className="space-y-4 rounded-2xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-base font-bold text-ink">Templates</h3><p className="mt-0.5 text-[13px] text-muted">Pick one to see it large. The one marked In use is the one that is sent.</p></div>
        <button type="button" onClick={() => setAdding(true)} className={mainBtn}><Plus aria-hidden /> New template</button>
      </div>
      <div className="grid grid-cols-1 gap-5 2xl:grid-cols-[17rem_minmax(0,1fr)]">
        <ul aria-label="Templates of this email" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-1 2xl:content-start">
          {tiles.map((t) => {
            const b = badge(t)
            return (
              <li key={t.id}>
                <button type="button" aria-pressed={t.id === tile.id} onClick={() => setPicked(t.id)} className={cn("block w-full rounded-xl border p-2.5 text-left transition-colors", t.id === tile.id ? "border-brand ring-2 ring-brand/25" : "border-line hover:border-brand")}>
                  <Thumb html={pictures.find((p) => p.id === t.id)?.html ?? ""} title={t.name} />
                  <span className="mt-2.5 flex flex-wrap items-center gap-1.5 px-0.5"><b className="min-w-0 break-words text-sm font-semibold text-ink">{t.name}</b>{b && <span className={cn(pill, b[1])}>{b[0]}</span>}</span>
                  {t.updated && <span className="mt-0.5 block px-0.5 text-xs text-muted">{t.updated}</span>}
                </button>
              </li>
            )
          })}
        </ul>

        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-ink">{tile.name}{badge(tile) && <span className={cn(pill, badge(tile)![1])}>{badge(tile)![0]}</span>}</h4>
              {tile.description && <p className="mt-0.5 break-words text-[13px] text-muted">{tile.description}</p>}
            </div>
            <DeviceSwitch mobile={mobile} onChange={setMobile} />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {design ? (
              <>
                <a href={builderUrl(orgSlug, row.key, design.id)} className={cn(plainBtn, "h-9")}><Paintbrush aria-hidden /> Edit</a>
                {design.status !== "used" && <button type="button" disabled={pending} onClick={() => run(() => publishFromListAction(orgSlug, design.id))} className={cn(mainBtn, "h-9")}><CirclePlay aria-hidden /> {design.status === "changed" ? "Publish changes" : "Publish and use"}</button>}
                <button type="button" disabled={pending} onClick={() => run(() => duplicateDesignAction(orgSlug, design.id))} className={small}><Copy aria-hidden /> Duplicate</button>
                <button type="button" disabled={pending} onClick={() => setDeleting(design)} className={cn(small, "hover:text-red-600")}><Trash2 aria-hidden /> Delete</button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => setAdding(true)} className={cn(plainBtn, "h-9")}><Plus aria-hidden /> Make my own from it</button>
                {!originalInUse && <button type="button" disabled={pending} onClick={() => run(() => originalAgainAction(orgSlug, row.key))} className={cn(mainBtn, "h-9")}><RotateCcw aria-hidden /> Use the original</button>}
              </>
            )}
            <RunMessage message={message} />
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-[#f8fafb]">
            <p className="break-words border-b border-line bg-white px-4 py-2.5 text-sm"><span className="text-muted">Subject: </span><b className="font-semibold">{pic?.subject || "No subject"}</b><span className="ml-2 text-xs text-muted">with example values, {mobile ? `on a phone (${PHONE}px)` : `on a computer (${DESK}px)`}</span></p>
            {pic?.html ? <DevicePreview key={`${tile.id}-${mobile}`} html={pic.html} title={`Preview of ${tile.name}, ${mobile ? "phone" : "computer"}`} mobile={mobile} />
              : <p className="px-4 py-16 text-center text-sm text-muted">This template cannot be shown. Open it in the editor to fix it.</p>}
          </div>
        </div>
      </div>

      {adding && <NewTemplate orgSlug={orgSlug} rows={[row]} event={row.key} onClose={() => setAdding(false)} />}
      {deleting && (
        <Panel title={`Delete ${deleting.name}?`} busy={pending} onClose={() => setDeleting(null)}>
          <p className="text-sm text-muted">{deleting.status === "used" || deleting.status === "changed" ? "It is in use. After deleting it, the original email is sent again. " : ""}This cannot be undone.</p>
          <div className="mt-5 flex gap-2.5">
            <button type="button" disabled={pending} onClick={() => run(() => deleteDesignAction(orgSlug, deleting.id), () => { setDeleting(null); setPicked("original") })} className={cn(mainBtn, "bg-red-600 hover:bg-red-700")}><Trash2 aria-hidden /> {pending ? "Deleting…" : "Delete"}</button>
            <button type="button" disabled={pending} onClick={() => setDeleting(null)} className={plainBtn}>Cancel</button>
          </div>
        </Panel>
      )}
    </section>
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
