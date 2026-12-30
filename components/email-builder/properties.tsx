"use client"

import { Plus, Trash2 } from "lucide-react"
import { NETWORKS, type Block, type Box, type Network, type Picture, type Row, type Words } from "@/lib/email-builder/design"
import { findBlock, setColumns } from "@/lib/email-builder/edit"
import type { EmailVar } from "@/lib/email-templates"
import { cn } from "@/lib/utils"
import { BLOCK_NAME, ROW_NAME } from "./canvas"
import { useBuilder, useBuilderStore } from "./store"
import { AlignField, BoxField, Check, Choice, ColorField, FontField, Group, ImageField, input, Labelled, LinkField, NumberField, tool } from "./ui"
import { VariableInput } from "./variables"

/** The right side: the options of what is selected, or of the whole email. */
export function Properties() {
  const selected = useBuilder((s) => s.selected)
  const block = useBuilder((s) => (s.selected ? findBlock(s.design, s.selected) : undefined))
  const row = useBuilder((s) => s.design.rows.find((r) => r.id === s.selected))
  const title = block ? BLOCK_NAME[block.type] : row ? ROW_NAME[row.kind] : "Email settings"
  return (
    <div key={selected ?? "email"}>
      <h2 className="border-b border-line px-4 py-3 text-sm font-semibold text-ink">{title}</h2>
      {block ? <BlockOptions b={block} /> : row ? <RowOptions r={row} /> : <EmailOptions />}
    </div>
  )
}

const two = "grid grid-cols-2 gap-3"

function BlockOptions({ b }: { b: Block }) {
  const change = useBuilder((s) => s.block)
  const vars = useBuilder((s) => s.event.vars)
  const set = (patch: Record<string, unknown>) => change(b.id, patch as Partial<Block>, `${b.id}:${Object.keys(patch).join()}`)
  return (
    <>
      <Own b={b} set={set} vars={vars} />
      <Group title="Space and background">
        <BoxField text="Padding, inside" value={b.pad as Box} onChange={(pad) => set({ pad })} />
        <BoxField text="Margin, outside" value={b.margin as Box} onChange={(margin) => set({ margin })} />
        <ColorField text="Background colour" value={b.bg} none="None" onChange={(bg) => set({ bg })} />
      </Group>
    </>
  )
}

type Set = (patch: Record<string, unknown>) => void

function Own({ b, set, vars }: { b: Block; set: Set; vars: EmailVar[] }) {
  switch (b.type) {
    case "text":
    case "heading": return <WordsOptions b={b} set={set} />
    case "image":
    case "logo":
    case "video": return <PictureOptions b={b} set={set} vars={vars} />
    case "button": return (
      <>
        <Group title="Button">
          <div><span className="mb-1 block text-xs font-medium text-muted">Text</span><VariableInput label="Button text" value={b.text} max={200} placeholder="Type @ to add a variable" onChange={(text) => set({ text })} /></div>
          <LinkField text="Link" value={b.href} vars={vars} onChange={(href) => set({ href })} />
        </Group>
        <Group title="Look">
          <div className={two}><ColorField text="Button colour" value={b.fill} onChange={(fill) => set({ fill })} /><ColorField text="Text colour" value={b.color} onChange={(color) => set({ color })} /></div>
          <div className={two}>
            <NumberField text="Text size" unit="px" value={b.size} min={8} max={48} onChange={(size) => set({ size })} />
            <NumberField text="Rounded corners" unit="px" value={b.radius} min={0} max={100} onChange={(radius) => set({ radius })} />
            <NumberField text="Height around text" unit="px" value={b.inner[0]} min={0} max={60} onChange={(n) => set({ inner: [n, b.inner[1]] })} />
            <NumberField text="Width around text" unit="px" value={b.inner[1]} min={0} max={120} onChange={(n) => set({ inner: [b.inner[0], n] })} />
          </div>
          <NumberField text="Width, 0 to fit the text" unit="px" value={b.width} min={0} max={1000} onChange={(width) => set({ width })} />
          <AlignField value={b.align} onChange={(align) => set({ align })} />
          <Check text="Bold text" on={b.bold} onChange={(bold) => set({ bold })} />
        </Group>
      </>
    )
    case "divider": return (
      <Group title="Line">
        <ColorField text="Colour" value={b.color} onChange={(color) => set({ color })} />
        <div className={two}><NumberField text="Thickness" unit="px" value={b.thickness} min={1} max={20} onChange={(thickness) => set({ thickness })} /><NumberField text="Width" unit="%" value={b.width} min={5} max={100} onChange={(width) => set({ width })} /></div>
      </Group>
    )
    case "spacer": return <Group title="Space"><NumberField text="Height" unit="px" value={b.height} min={4} max={300} onChange={(height) => set({ height })} /></Group>
    case "social": {
      const left = (Object.keys(NETWORKS) as Network[]).filter((n) => !b.items.some((i) => i.net === n))
      const put = (n: number, href: string) => set({ items: b.items.map((x, j) => (j === n ? { ...x, href } : x)) })
      return (
        <Group title="Networks">
          {b.items.map((i, n) => (
            <div key={i.net} className="flex items-start gap-1.5">
              <div className="min-w-0 flex-1"><LinkField text={NETWORKS[i.net]} value={i.href} placeholder="https://" onChange={(href) => put(n, href)} /></div>
              <button type="button" title={`Remove ${NETWORKS[i.net]}`} aria-label={`Remove ${NETWORKS[i.net]}`} onClick={() => set({ items: b.items.filter((x) => x !== i) })} className={cn(tool, "mt-5 h-9 text-red-600")}><Trash2 aria-hidden /></button>
            </div>
          ))}
          {left.length > 0 && <div className="flex flex-wrap gap-1.5">{left.map((n) => <button key={n} type="button" onClick={() => set({ items: [...b.items, { net: n, href: "" }] })} className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-brand px-2.5 text-xs font-semibold text-brand hover:bg-brand-tint"><Plus className="h-3.5 w-3.5" aria-hidden /> {NETWORKS[n]}</button>)}</div>}
          <div className={two}><NumberField text="Icon size" unit="px" value={b.size} min={16} max={64} onChange={(size) => set({ size })} /><NumberField text="Space between" unit="px" value={b.gap} min={0} max={40} onChange={(gap) => set({ gap })} /></div>
          <AlignField value={b.align} onChange={(align) => set({ align })} />
        </Group>
      )
    }
    case "html": return (
      <Group title="HTML">
        <textarea aria-label="HTML" className={cn(input, "h-56 resize-y py-2 font-mono text-xs leading-relaxed")} value={b.html} maxLength={20_000} spellCheck={false} onChange={(e) => set({ html: e.target.value })} />
        <p className="text-xs text-muted">Scripts, forms and styles that emails do not support are removed. A link, code or password variable can be text, or a link as a whole, but not a part of an address.</p>
      </Group>
    )
  }
}

function WordsOptions({ b, set }: { b: Words; set: Set }) {
  const st = useBuilder((s) => s.design.settings)
  const style = (key: "bold" | "italic" | "underline", text: string, cls: string) => <button type="button" aria-pressed={b[key]} onClick={() => set({ [key]: !b[key] })} className={cn(tool, "flex-1", cls)}>{text}</button>
  return (
    <Group title="All of this text">
      <p className="text-xs text-muted">To change only some words, select them and use the toolbar at the top.</p>
      {b.type === "heading" && <Choice text="Level" value={String(b.level)} options={[{ value: "1", label: "Heading 1" }, { value: "2", label: "Heading 2" }, { value: "3", label: "Heading 3" }]} onChange={(l) => set({ level: Number(l), size: { 1: 26, 2: 21, 3: 17 }[l] })} />}
      <FontField value={b.font} inherit onChange={(font) => set({ font })} />
      <div className={two}>
        <NumberField text="Size" unit="px" value={b.size} min={8} max={96} onChange={(size) => set({ size })} />
        <NumberField text="Line height" value={b.lineHeight} min={1} max={3} step={0.1} onChange={(lineHeight) => set({ lineHeight })} />
      </div>
      <NumberField text="Space between letters" unit="px" value={b.spacing} min={-2} max={20} step={0.5} onChange={(spacing) => set({ spacing })} />
      <div className="flex gap-1 rounded-lg border border-line p-0.5">{style("bold", "Bold", "font-bold")}{style("italic", "Italic", "italic")}{style("underline", "Underline", "underline")}</div>
      <ColorField text="Text colour" value={b.color} none="Same as the email" onChange={(color) => set({ color })} />
      <AlignField value={b.align || st.align} justify onChange={(align) => set({ align })} />
    </Group>
  )
}

function PictureOptions({ b, set, vars }: { b: Picture; set: Set; vars: EmailVar[] }) {
  return (
    <>
      <Group title={b.type === "video" ? "Video" : "Picture"}>
        {b.type === "video" && (
          <>
            <LinkField text="Link to the video" value={b.href} vars={vars} placeholder="https://www.youtube.com/watch?v=…" onChange={(href) => set({ href })} />
            {youtube(b.href) && !b.src && <button type="button" onClick={() => set({ src: youtube(b.href), alt: b.alt || "Video thumbnail" })} className="text-[13px] font-medium text-brand hover:underline">Use the YouTube thumbnail</button>}
            <Labelled text="Words under the picture"><input className={input} value={b.caption} maxLength={200} onChange={(e) => set({ caption: e.target.value })} /></Labelled>
            <p className="text-xs text-muted">Email apps cannot play videos. A click on the picture opens the video.</p>
          </>
        )}
        <ImageField value={b.src} onChange={(src) => set({ src })} />
        <Labelled text="Description (alt text)"><input className={input} value={b.alt} maxLength={300} placeholder="What the picture shows" onChange={(e) => set({ alt: e.target.value })} /></Labelled>
        {b.type !== "video" && <LinkField text="Link when clicked" value={b.href} vars={vars} onChange={(href) => set({ href })} />}
      </Group>
      <Group title="Size and look">
        <div className={two}><NumberField text="Width, 0 is full" unit="px" value={b.width} min={0} max={1000} onChange={(width) => set({ width })} /><NumberField text="Height, 0 is auto" unit="px" value={b.height} min={0} max={2000} onChange={(height) => set({ height })} /></div>
        <NumberField text="Rounded corners" unit="px" value={b.radius} min={0} max={200} onChange={(radius) => set({ radius })} />
        <AlignField value={b.align} onChange={(align) => set({ align })} />
      </Group>
    </>
  )
}

const youtube = (url: string) => {
  const id = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(url)?.[1]
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : ""
}

const LAYOUTS: { name: string; widths: number[] }[] = [
  { name: "One column", widths: [100] }, { name: "Two equal", widths: [50, 50] }, { name: "Narrow and wide", widths: [33.3, 66.7] }, { name: "Wide and narrow", widths: [66.7, 33.3] },
  { name: "Three equal", widths: [33.3, 33.3, 33.4] }, { name: "Four equal", widths: [25, 25, 25, 25] },
]

function RowOptions({ r }: { r: Row }) {
  const store = useBuilderStore()
  const change = useBuilder((s) => s.row)
  const set = (patch: Partial<Row>) => change(r.id, patch, `${r.id}:${Object.keys(patch).join()}`)
  const cols = (widths: number[]) => store.getState().change(setColumns(store.getState().design, r.id, widths), `${r.id}:cols`)
  return (
    <>
      <Group title="Columns">
        <div className="grid grid-cols-3 gap-2">
          {LAYOUTS.map((l) => {
            const on = l.widths.length === r.cols.length && l.widths.every((w, i) => Math.abs(w - r.cols[i].width) < 1)
            return <button key={l.name} type="button" title={l.name} aria-label={l.name} aria-pressed={on} onClick={() => cols(l.widths)} className="flex h-10 gap-1 rounded-lg border border-line p-1.5 hover:border-brand aria-pressed:border-brand aria-pressed:bg-brand-tint">{l.widths.map((w, i) => <span key={i} style={{ width: `${w}%` }} className="rounded-sm bg-brand-light" />)}</button>
          })}
        </div>
        {r.cols.length === 2 && <NumberField text="Width of the first column" unit="%" value={Math.round(r.cols[0].width)} min={10} max={90} onChange={(n) => cols([n, 100 - n])} />}
        {r.cols.length > 1 && (
          <>
            <Choice text="Line up columns" value={r.valign} options={[{ value: "top", label: "At the top" }, { value: "middle", label: "In the middle" }, { value: "bottom", label: "At the bottom" }]} onChange={(valign) => set({ valign })} />
            <Check text="Put columns under each other on phones" on={r.stack} onChange={(stack) => set({ stack })} />
          </>
        )}
      </Group>
      <Group title="Background">
        <ColorField text="Colour" value={r.bg} none="None" onChange={(bg) => set({ bg })} />
        <div><span className="mb-1 block text-xs font-medium text-muted">Picture</span><ImageField value={r.bgImage} onChange={(bgImage) => set({ bgImage })} /></div>
        {r.bgImage && <p className="text-xs text-muted">Outlook on Windows does not show background pictures. Also choose a colour, so the text stays readable.</p>}
      </Group>
      <Group title="Space and border">
        <BoxField text="Padding" value={r.pad as Box} onChange={(pad) => set({ pad })} />
        <div className={two}><NumberField text="Border" unit="px" value={r.border} min={0} max={20} onChange={(border) => set({ border })} /><NumberField text="Rounded corners" unit="px" value={r.radius} min={0} max={100} onChange={(radius) => set({ radius })} /></div>
        {r.border > 0 && <ColorField text="Border colour" value={r.borderColor} onChange={(borderColor) => set({ borderColor })} />}
      </Group>
    </>
  )
}

function EmailOptions() {
  const store = useBuilderStore()
  const design = useBuilder((s) => s.design)
  const name = useBuilder((s) => s.name)
  const description = useBuilder((s) => s.description)
  const event = useBuilder((s) => s.event)
  const write = useBuilder((s) => s.write)
  const st = design.settings
  const set = (patch: Partial<typeof st>) => store.getState().change({ ...design, settings: { ...st, ...patch } }, `email:${Object.keys(patch).join()}`)
  const part = (kind: "header" | "footer", text: string) => {
    const row = design.rows.find((r) => r.kind === kind)
    return <button type="button" onClick={() => (row ? store.getState().set({ selected: row.id }) : store.getState().add({ layout: kind }))} className="h-9 rounded-lg border border-line text-[13px] font-medium text-ink hover:border-brand hover:text-brand">{row ? `Edit ${text}` : `Add ${text}`}</button>
  }
  return (
    <>
      <Group title="Template">
        <Labelled text="Name"><input className={input} value={name} maxLength={100} onChange={(e) => write({ name: e.target.value })} /></Labelled>
        <Labelled text="Description"><textarea className={cn(input, "h-16 resize-none py-2")} value={description} maxLength={300} placeholder="What this version is for" onChange={(e) => write({ description: e.target.value })} /></Labelled>
        <p className="text-xs text-muted"><b className="font-semibold text-ink">{event.group}: {event.title}.</b> Sent when: {event.when}</p>
      </Group>
      <Group title="Page">
        <NumberField text="Email width" unit="px" value={st.width} min={320} max={900} onChange={(width) => set({ width })} />
        <ColorField text="Background colour" value={st.bg} onChange={(bg) => set({ bg })} />
        <ColorField text="Content background colour" value={st.contentBg} onChange={(contentBg) => set({ contentBg })} />
        <BoxField text="Space around the email" value={st.pad as Box} onChange={(pad) => set({ pad })} />
      </Group>
      <Group title="Text">
        <FontField value={st.font} onChange={(font) => set({ font: font as typeof st.font })} />
        <div className="flex items-end gap-2">
          <div className="flex-1"><NumberField text="Text size" unit="px" value={st.size} min={8} max={40} onChange={(size) => set({ size })} /></div>
          <button type="button" title="Gives every text block this size" onClick={() => store.getState().change({ ...design, rows: design.rows.map((r) => ({ ...r, cols: r.cols.map((c) => ({ ...c, blocks: c.blocks.map((b) => (b.type === "text" ? { ...b, size: st.size } : b)) })) })) })} className="h-9 rounded-lg border border-line px-3 text-[13px] font-medium text-ink hover:border-brand hover:text-brand">Use for all text</button>
        </div>
        <ColorField text="Text colour" value={st.color} onChange={(color) => set({ color })} />
        <ColorField text="Link colour" value={st.linkColor} onChange={(linkColor) => set({ linkColor })} />
        <AlignField value={st.align} onChange={(align) => set({ align: align as typeof st.align })} />
      </Group>
      <Group title="Header and footer"><div className={two}>{part("header", "header")}{part("footer", "footer")}</div></Group>
    </>
  )
}
