"use client"

import { useEffect, useId, useRef, useState } from "react"
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Braces, ImageUp, Loader2, Trash2 } from "lucide-react"
import { FONT_NAMES, isImage, isLink, type Box } from "@/lib/email-builder/design"
import type { EmailVar } from "@/lib/email-templates"
import { cn } from "@/lib/utils"

/* Small controls the builder's panels share. */

export const input = "h-9 w-full rounded-lg border border-gray-300 bg-white px-2.5 text-[13px] text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
export const tool = "inline-flex h-8 min-w-8 flex-shrink-0 items-center justify-center gap-1.5 rounded-md px-1.5 text-[13px] text-ink hover:bg-page disabled:pointer-events-none disabled:opacity-35 aria-pressed:bg-brand-tint aria-pressed:text-brand-dark [&>svg]:h-4 [&>svg]:w-4"
const label = "mb-1 block text-xs font-medium text-muted"

export function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-b border-line px-4 py-4 last:border-0">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">{title}</h3>
      {children}
    </section>
  )
}

export function Labelled({ text, children }: { text: string; children: React.ReactNode }) {
  return <label className="block min-w-0"><span className={label}>{text}</span>{children}</label>
}

/** A number that may be half typed: it is used once it is in range, and put right on leaving the field. */
export function NumberField({ text, value, min, max, step = 1, unit, onChange }: { text: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (n: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <Labelled text={unit ? `${text} (${unit})` : text}>
      <input
        type="number" inputMode="decimal" className={input} min={min} max={max} step={step} value={typed ?? value}
        onChange={(e) => {
          setTyped(e.target.value)
          const n = Number(e.target.value)
          if (e.target.value !== "" && n >= min && n <= max) onChange(n)
        }}
        onBlur={() => {
          const n = Number(typed)
          if (typed !== null && typed !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)))
          setTyped(null)
        }}
      />
    </Labelled>
  )
}

export function ColorField({ text, value, none, onChange }: { text: string; value: string; none?: string; onChange: (c: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <div>
      <span className={label}>{text}</span>
      <div className="flex items-center gap-2">
        <span className="relative h-9 w-9 flex-shrink-0 overflow-hidden rounded-lg border border-gray-300" style={value ? { background: value } : { background: "linear-gradient(45deg,#fff 46%,#ef4444 46%,#ef4444 54%,#fff 54%)" }}>
          <input type="color" aria-label={text} value={value || "#ffffff"} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </span>
        <input
          aria-label={`${text} code`} className={input} placeholder={none ?? "#3a5a8c"} value={typed ?? value} maxLength={7}
          onChange={(e) => {
            setTyped(e.target.value)
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase())
          }}
          onBlur={() => setTyped(null)}
        />
        {none && value && <button type="button" onClick={() => onChange("")} className="text-xs font-medium text-brand hover:underline">Clear</button>}
      </div>
    </div>
  )
}

export function Choice<T extends string>({ text, value, options, onChange }: { text: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <Labelled text={text}>
      <select className={input} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Labelled>
  )
}
export const FontField = ({ value, inherit, onChange }: { value: string; inherit?: boolean; onChange: (f: string) => void }) => (
  <Choice text="Font" value={value} onChange={onChange} options={[...(inherit ? [{ value: "", label: "Same as the email" }] : []), ...FONT_NAMES.map((f) => ({ value: f as string, label: f as string }))]} />
)

const ALIGN = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify }
export type Align = keyof typeof ALIGN
export function AlignField({ value, justify, onChange }: { value: string; justify?: boolean; onChange: (a: Align) => void }) {
  return (
    <div role="group" aria-label="Alignment">
      <span className={label}>Alignment</span>
      <div className="flex gap-1 rounded-lg border border-line p-0.5">
        {(Object.keys(ALIGN) as Align[]).filter((a) => a !== "justify" || justify).map((a) => {
          const Icon = ALIGN[a]
          return <button key={a} type="button" title={`Align ${a}`} aria-label={`Align ${a}`} aria-pressed={value === a} onClick={() => onChange(a)} className={cn(tool, "flex-1")}><Icon aria-hidden /></button>
        })}
      </div>
    </div>
  )
}

const SIDES = ["Top", "Right", "Bottom", "Left"]
export function BoxField({ text, value, onChange }: { text: string; value: Box; onChange: (b: Box) => void }) {
  return (
    <fieldset>
      <legend className={label}>{text} (px)</legend>
      <div className="grid grid-cols-4 gap-1.5">
        {SIDES.map((s, i) => <NumberField key={s} text={s} value={value[i]} min={0} max={200} onChange={(n) => onChange(value.map((v, j) => (j === i ? n : v)) as Box)} />)}
      </div>
    </fieldset>
  )
}

export function Check({ text, on, onChange }: { text: string; on: boolean; onChange: (on: boolean) => void }) {
  return <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-ink"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-brand" /> {text}</label>
}

/** A button that opens a small box under it. The box is fixed, so a scrolling panel never cuts it off. */
export function Popover({ title, icon, text, className, keepFocus, children }: { title: string; icon: React.ReactNode; text?: string; className?: string; keepFocus?: boolean; children: (close: () => void) => React.ReactNode }) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!at) return
    const away = (e: Event) => { if (!ref.current?.contains(e.target as globalThis.Node)) setAt(null) }
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setAt(null) } }
    document.addEventListener("mousedown", away)
    document.addEventListener("keydown", key, true)
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key, true) }
  }, [at])
  return (
    <span ref={ref} className="inline-flex">
      <button
        type="button" title={title} aria-label={title} aria-expanded={!!at} className={className ?? tool}
        onMouseDown={(e) => keepFocus && e.preventDefault()}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(at ? null : { top: Math.min(r.bottom + 6, window.innerHeight - 330), left: Math.max(8, Math.min(r.left, window.innerWidth - 300)) }) }}
      >{icon}{text}</button>
      {at && <div style={at} className="fixed z-[80] max-h-80 w-72 overflow-y-auto rounded-xl border border-line bg-white p-2 text-left text-sm text-ink shadow-xl">{children(() => setAt(null))}</div>}
    </span>
  )
}

/** The list of placeholders this email has data for. */
export function VariablePicker({ vars, onPick, className, text, keepFocus }: { vars: EmailVar[]; onPick: (key: string) => void; className?: string; text?: string; keepFocus?: boolean }) {
  const [q, setQ] = useState("")
  return (
    <Popover title="Insert a variable" icon={<Braces aria-hidden />} text={text} className={className} keepFocus={keepFocus}>
      {(close) => (
        <>
          {vars.length > 6 && <input autoFocus aria-label="Search variables" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className={cn(input, "mb-1.5")} />}
          <ul>
            {vars.filter((v) => `${v.label} ${v.key}`.toLowerCase().includes(q.trim().toLowerCase())).map((v) => (
              <li key={v.key}><button type="button" onClick={() => { onPick(v.key); setQ(""); close() }} className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-page">
                <span className="block text-[13px] font-medium">{v.label}{v.required && <span className="text-muted"> (needed)</span>}</span>
                <span className="block text-xs text-muted">{`{{${v.key}}}`}</span>
              </button></li>
            ))}
          </ul>
        </>
      )}
    </Popover>
  )
}

/** A text field that only passes on usable addresses, and says when one is not. */
export function LinkField({ text, value, vars, placeholder = "https://", onChange }: { text: string; value: string; vars?: EmailVar[]; placeholder?: string; onChange: (s: string) => void }) {
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  const shown = typed ?? value
  const links = vars?.filter((v) => v.kind === "link") ?? []
  const wrong = !!shown.trim() && !isLink(shown.trim())
  const use = (s: string) => {
    setTyped(s)
    if (!s.trim() || isLink(s.trim())) onChange(s.trim())
  }
  const leave = () => {
    // "example.com" is what most people type
    if (typed && wrong && isLink(`https://${typed.trim()}`) && typed.includes(".")) onChange(`https://${typed.trim()}`)
    else if (wrong) return
    setTyped(null)
  }
  return (
    <div>
      <label htmlFor={id} className={label}>{text}</label>
      <div className="flex gap-1.5">
        <input id={id} className={input} value={shown} placeholder={placeholder} onChange={(e) => use(e.target.value)} onBlur={leave} aria-invalid={wrong} />
        {links.length > 0 && <VariablePicker vars={links} onPick={(k) => { setTyped(null); onChange(`{{${k}}}`) }} className={cn(tool, "h-9 w-9 border border-gray-300")} />}
      </div>
      {wrong && <p role="alert" className="mt-1 text-xs text-red-600">Not saved yet: start with https://, mailto: or tel:</p>}
    </div>
  )
}

const TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"]
export async function uploadImage(file: File): Promise<{ src: string; width: number }> {
  if (!TYPES.includes(file.type)) throw new Error("Choose a JPG, PNG, GIF or WebP picture")
  if (file.size > 5 * 1024 * 1024) throw new Error("The picture is larger than 5 MB")
  const form = new FormData()
  form.set("file", file)
  const r = await fetch("/api/email-images", { method: "POST", body: form }).then((x) => x.json()).catch(() => null)
  if (!r?.ok) throw new Error(r?.message ?? "The picture could not be uploaded. Check your connection and try again.")
  return r
}

export function UploadButton({ text, className, onDone }: { text: string; className?: string; onDone: (src: string, width: number) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const pick = async (file?: File) => {
    if (!file) return
    setBusy(true)
    setError("")
    try {
      const r = await uploadImage(file)
      onDone(r.src, r.width)
    } catch (e) {
      setError(e instanceof Error ? e.message : "The picture could not be uploaded")
    }
    setBusy(false)
  }
  return (
    <span className="block">
      <button type="button" disabled={busy} onClick={(e) => { e.stopPropagation(); ref.current?.click() }} className={className ?? "inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60"}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ImageUp className="h-4 w-4" aria-hidden />} {busy ? "Uploading…" : text}
      </button>
      <input ref={ref} type="file" hidden accept={TYPES.join(",")} aria-label={text} onClick={(e) => e.stopPropagation()} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = "" }} />
      {error && <span role="alert" className="mt-1.5 block text-xs text-red-600">{error}</span>}
    </span>
  )
}

/** Upload, replace, use a link to a picture, or remove it. */
export function ImageField({ value, onChange }: { value: string; onChange: (src: string, width?: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  const shown = typed ?? (value.startsWith("/") ? "" : value)
  const wrong = !!shown.trim() && !isImage(shown.trim())
  return (
    <div className="space-y-2.5">
      <UploadButton text={value ? "Replace picture" : "Upload a picture"} onDone={(src, w) => { setTyped(null); onChange(src, w) }} />
      <Labelled text="Or the address of a picture">
        <input className={input} placeholder={value.startsWith("/") ? "Using your uploaded picture" : "https://"} value={shown} aria-invalid={wrong} onChange={(e) => { setTyped(e.target.value); if (isImage(e.target.value.trim())) onChange(e.target.value.trim()) }} onBlur={() => !wrong && setTyped(null)} />
      </Labelled>
      {wrong && <p role="alert" className="text-xs text-red-600">Not saved yet: it must start with https://</p>}
      {value && <button type="button" onClick={() => { setTyped(null); onChange("") }} className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:underline"><Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove picture</button>}
    </div>
  )
}
