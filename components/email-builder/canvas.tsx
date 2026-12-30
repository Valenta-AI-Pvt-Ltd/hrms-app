"use client"

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { EditorContent, useEditor } from "@tiptap/react"
import { ArrowDown, ArrowUp, Copy, GripVertical, ImageIcon, Layers, PlaySquare, Trash2 } from "lucide-react"
import { FONTS, NETWORKS, type Block, type Picture, type Row, type Words } from "@/lib/email-builder/design"
import { cleanHtml } from "@/lib/email-builder/clean"
import type { Target } from "@/lib/email-builder/edit"
import { wordsLook } from "@/lib/email-builder/html"
import { cn } from "@/lib/utils"
import { useBuilder, useBuilderStore } from "./store"
import { textExtensions } from "./text-extensions"
import { UploadButton } from "./ui"
import { DropCaret, dropProps, VariableMenu } from "./variables"

/* The email as it will look, with everything on it editable. The look comes from the same numbers as html.ts. */

const px = (b: number[]) => b.map((n) => `${n}px`).join(" ")
export const BLOCK_NAME: Record<Block["type"], string> = { text: "Text", heading: "Heading", image: "Image", logo: "Logo", video: "Video", button: "Button", divider: "Divider", spacer: "Spacer", social: "Social icons", html: "HTML" }
export const ROW_NAME: Record<Row["kind"], string> = { section: "Section", header: "Header", footer: "Footer" }

export function Canvas() {
  const store = useBuilderStore()
  const rows = useBuilder((s) => s.design.rows)
  const st = useBuilder((s) => s.design.settings)
  const mobile = useBuilder((s) => s.mobile)
  const dropAt = useBuilder((s) => (s.drop && "at" in s.drop ? s.drop.at : -1))
  const dragging = useBuilder((s) => !!s.drag)

  const over = (e: React.DragEvent) => {
    if (!store.getState().drag) return
    e.preventDefault()
    aim(store, { at: store.getState().design.rows.length })
  }
  return (
    <div
      className="min-h-full" style={{ background: st.bg, padding: px(st.pad) }}
      onDragOver={over}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && store.getState().set({ drop: null })}
      onDrop={(e) => { e.preventDefault(); store.getState().dropHere() }}
      onClick={() => store.getState().set({ selected: null })}
    >
      <DropCaret />
      <div data-canvas className="mx-auto shadow-sm transition-[max-width]" style={{ maxWidth: mobile ? 375 : st.width, background: st.contentBg }}>
        {rows.map((r, i) => (
          <div key={r.id}>
            {dropAt === i && <DropLine />}
            <RowView row={r} index={i} mobile={mobile} />
          </div>
        ))}
        {dropAt === rows.length && <DropLine />}
        {!rows.length && (
          <div className={cn("m-6 rounded-xl border-2 border-dashed px-6 py-16 text-center", dragging ? "border-brand bg-brand-tint" : "border-gray-300")}>
            <Layers className="mx-auto h-8 w-8 text-gray-400" aria-hidden />
            <p className="mt-3 text-[15px] font-semibold text-ink">Your email is empty</p>
            <p className="mt-1 text-sm text-muted">Drag something here from the left, or click it to add it.</p>
          </div>
        )}
      </div>
    </div>
  )
}

const DropLine = () => <div aria-hidden className="relative z-10 h-0"><div className="absolute inset-x-1 -top-0.5 h-1 rounded-full bg-brand shadow" /></div>

function aim(store: ReturnType<typeof useBuilderStore>, t: Target) {
  const { drop, set } = store.getState()
  if (JSON.stringify(drop) !== JSON.stringify(t)) set({ drop: t })
}

/** Move, copy and delete for the selected block or section. The grip is what is dragged, so text can still be selected. */
function Handles({ id, name, row, first }: { id: string; name: string; row?: string; first?: boolean }) {
  const store = useBuilderStore()
  const s = store.getState()
  const b = "flex h-7 w-7 items-center justify-center hover:bg-white/20 [&>svg]:h-3.5 [&>svg]:w-3.5"
  const act = (f: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); f() }
  return (
    <div contentEditable={false} className={cn("absolute right-0 z-20 flex select-none items-center overflow-hidden rounded-md text-white shadow-lg", row ? "bg-brand" : "bg-ink", first ? "top-0" : "-top-7")} onClick={(e) => e.stopPropagation()}>
      <span
        draggable title="Drag to move" className="flex h-7 cursor-grab items-center gap-1 pl-1.5 pr-2 text-[11px] font-semibold active:cursor-grabbing [&>svg]:h-3.5 [&>svg]:w-3.5"
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move"
          e.dataTransfer.setData("text/plain", name)
          const box = e.currentTarget.closest("[data-item]")
          if (box) e.dataTransfer.setDragImage(box, 20, 10)
          setTimeout(() => store.getState().set({ drag: row ? { moveBlock: id } : { moveRow: id } })) // after the browser took its picture
        }}
        onDragEnd={() => store.getState().set({ drag: null, drop: null })}
      ><GripVertical aria-hidden /> {name}</span>
      {row && <button type="button" title="Select the section" aria-label="Select the section" onClick={act(() => s.set({ selected: row }))} className={b}><Layers aria-hidden /></button>}
      <button type="button" title="Move up" aria-label="Move up" onClick={act(() => s.move(id, -1))} className={b}><ArrowUp aria-hidden /></button>
      <button type="button" title="Move down" aria-label="Move down" onClick={act(() => s.move(id, 1))} className={b}><ArrowDown aria-hidden /></button>
      <button type="button" title="Duplicate" aria-label="Duplicate" onClick={act(() => s.copy(id))} className={b}><Copy aria-hidden /></button>
      <button type="button" title="Delete" aria-label="Delete" onClick={act(() => s.remove(id))} className={cn(b, "hover:bg-red-600")}><Trash2 aria-hidden /></button>
    </div>
  )
}

const RowView = memo(function RowView({ row, index, mobile }: { row: Row; index: number; mobile: boolean }) {
  const store = useBuilderStore()
  const on = useBuilder((s) => s.selected === row.id)
  const moving = useBuilder((s) => !!s.drag && "moveRow" in s.drag && s.drag.moveRow === row.id)
  const total = row.cols.reduce((n, c) => n + c.width, 0)
  const stacked = mobile && row.stack && row.cols.length > 1

  const over = (e: React.DragEvent) => {
    const { drag } = store.getState()
    if (!drag || "variable" in drag) return // a variable goes into a text or a column
    const r = e.currentTarget.getBoundingClientRect()
    const y = e.clientY - r.top
    const edge = Math.min(10, r.height / 4)
    const whole = "moveRow" in drag || "layout" in drag
    // A block lands between two sections only at their very edge; a section always does
    if (!whole && y > edge && y < r.height - edge) return
    e.preventDefault()
    e.stopPropagation()
    aim(store, { at: y < r.height / 2 ? index : index + 1 })
  }
  return (
    <div
      data-item data-row={row.id} onDragOverCapture={over}
      onClick={(e) => { e.stopPropagation(); store.getState().set({ selected: row.id }) }}
      className={cn("group/row relative", on ? "z-10 outline-2 outline-brand" : "hover:outline-1 hover:outline-dashed hover:outline-brand-light", moving && "opacity-40")}
      style={{ padding: px(row.pad), backgroundColor: row.bg || undefined, backgroundImage: row.bgImage ? `url("${row.bgImage}")` : undefined, backgroundSize: "cover", backgroundPosition: "center", border: row.border ? `${row.border}px solid ${row.borderColor}` : undefined, borderRadius: row.radius || undefined }}
    >
      {on && <Handles id={row.id} name={ROW_NAME[row.kind]} first={index === 0} />}
      <div className={stacked ? "block" : "flex"} style={{ alignItems: { top: "flex-start", middle: "center", bottom: "flex-end" }[row.valign] }}>
        {row.cols.map((c, i) => <Column key={i} row={row.id} col={i} width={stacked ? 100 : (c.width / total) * 100} blocks={c.blocks} />)}
      </div>
    </div>
  )
})

function Column({ row, col, width, blocks }: { row: string; col: number; width: number; blocks: Block[] }) {
  const store = useBuilderStore()
  const at = useBuilder((s) => (s.drop && "row" in s.drop && s.drop.row === row && s.drop.col === col ? s.drop.index : -1))
  const blockDrag = useBuilder((s) => !!s.drag && ("block" in s.drag || "variable" in s.drag || "moveBlock" in s.drag))
  const over = (e: React.DragEvent) => {
    if (!blockDrag) return
    e.preventDefault()
    e.stopPropagation()
    // Before the first block whose middle is below the pointer
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(":scope > [data-item]")]
    const i = items.findIndex((x) => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2 })
    aim(store, { row, col, index: i < 0 ? items.length : i })
  }
  return (
    <div data-col={col} onDragOver={over} className="min-w-0" style={{ width: `${width}%` }}>
      {blocks.map((b, i) => [at === i && <DropLine key={`line-${b.id}`} />, <BlockView key={b.id} block={b} row={row} />])}
      {at === blocks.length && blocks.length > 0 && <DropLine />}
      {!blocks.length && <div className={cn("m-2 flex min-h-20 items-center justify-center rounded-lg border-2 border-dashed px-2 text-center text-xs", at >= 0 ? "border-brand bg-brand-tint text-brand-dark" : "border-gray-300 text-gray-500")}>Drop content here</div>}
    </div>
  )
}

const BlockView = memo(function BlockView({ block: b, row }: { block: Block; row: string }) {
  const store = useBuilderStore()
  const on = useBuilder((s) => s.selected === b.id)
  const moving = useBuilder((s) => !!s.drag && "moveBlock" in s.drag && s.drag.moveBlock === b.id)
  const select = () => {
    const s = store.getState()
    if (s.selected !== b.id) s.set({ selected: b.id })
  }
  return (
    <div
      data-item data-block={b.id} data-type={b.type} onClick={(e) => { e.stopPropagation(); select() }} onFocusCapture={select}
      className={cn("relative", on ? "z-10 outline-2 outline-ink" : "hover:outline-1 hover:outline-brand", moving && "opacity-40")} style={{ padding: px(b.margin) }}
    >
      {on && <Handles id={b.id} name={BLOCK_NAME[b.type]} row={row} />}
      <div style={{ padding: px(b.pad), background: b.bg || undefined }}><Inside b={b} on={on} /></div>
    </div>
  )
})

function Inside({ b, on }: { b: Block; on: boolean }) {
  const st = useBuilder((s) => s.design.settings)
  const vars = useBuilder((s) => s.event.vars)
  const side = "align" in b ? ({ left: "flex-start", center: "center", right: "flex-end", justify: "flex-start", "": "flex-start" } as const)[b.align] : undefined
  switch (b.type) {
    case "text":
    case "heading": return <TextView b={b} />
    case "image":
    case "logo":
    case "video": return <div className="flex flex-col" style={{ alignItems: side }}><PictureView b={b} on={on} />{b.type === "video" && b.src && b.href && b.caption && <span className="pt-2 text-sm underline" style={{ color: st.linkColor, fontFamily: FONTS[st.font] }}>▶ {b.caption}</span>}</div>
    case "button": {
      const text = b.text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => vars.find((v) => v.key === k)?.label ?? m)
      return (
        <div className="flex" style={{ justifyContent: side }}>
          <span className={cn("block max-w-full text-center", !b.text && "italic")} style={{ background: b.fill, color: b.color, fontSize: b.size, borderRadius: b.radius, padding: px(b.inner), width: b.width || undefined, fontWeight: b.bold ? 700 : 400, fontFamily: FONTS[st.font], lineHeight: 1.3 }}>{text || "Button text"}</span>
        </div>
      )
    }
    case "divider": return <div className="mx-auto" style={{ width: `${b.width}%`, borderTop: `${b.thickness}px solid ${b.color}` }} />
    case "spacer": return <div style={{ height: b.height }} className={cn("flex items-center justify-center text-[11px] text-gray-400", on && "bg-brand-tint/60")}>{on && `${b.height}px`}</div>
    case "social": return (
      <div className="flex flex-wrap" style={{ justifyContent: side, gap: b.gap }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the same picture the email uses */}
        {b.items.map((i, n) => <img key={n} src={`/email-assets/${i.net}.png`} alt={NETWORKS[i.net]} title={i.href || "No link yet: this icon is left out"} width={b.size} height={b.size} className={cn(!i.href && "opacity-35")} />)}
        {!b.items.length && <span className="text-sm text-gray-500">Add a network on the right</span>}
      </div>
    )
    case "html": return <HtmlView html={b.html} />
  }
}

/** Pasted HTML, cleaned as when it is sent, in its own frame: its styles cannot reach the builder. */
function HtmlView({ html }: { html: string }) {
  const st = useBuilder((s) => s.design.settings)
  const [height, setHeight] = useState(40)
  const clean = useMemo(() => cleanHtml(html), [html])
  if (!html.trim()) return <p className="py-4 text-center text-sm text-gray-500">Empty HTML block. Write the HTML on the right.</p>
  return <iframe title="HTML block" sandbox="allow-same-origin" srcDoc={`<!DOCTYPE html><body style="margin:0;display:flow-root;overflow:hidden;color:${st.color};font:${st.size}px ${FONTS[st.font].replaceAll('"', "'")}">${clean}</body>`} className="pointer-events-none w-full" style={{ height }} onLoad={(e) => setHeight(Math.min(2000, Math.max(24, e.currentTarget.contentDocument?.body.offsetHeight ?? 40)))} />
}

function PictureView({ b, on }: { b: Picture; on: boolean }) {
  const store = useBuilderStore()
  const company = useBuilder((s) => s.company)
  const st = useBuilder((s) => s.design.settings)
  const [failed, setFailed] = useState("")
  const put = (patch: Partial<Picture>, tag?: string) => store.getState().block(b.id, patch as Partial<Block>, tag)

  if (!b.src) {
    if (b.type === "logo" && !on) return <b style={{ fontFamily: FONTS[st.font], fontSize: 20, color: st.color }}>{company}</b>
    const Icon = b.type === "video" ? PlaySquare : ImageIcon
    return (
      <div className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 px-4 py-7 text-center">
        <Icon className="h-7 w-7 text-gray-400" aria-hidden />
        <span className="text-xs text-muted">{b.type === "video" ? "Add a thumbnail picture for the video" : b.type === "logo" ? `Until you add a logo, “${company}” is shown` : "JPG, PNG, GIF or WebP, up to 5 MB"}</span>
        <UploadButton text={b.type === "logo" ? "Upload a logo" : "Upload a picture"} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60" onDone={(src) => put({ src })} />
      </div>
    )
  }
  /** Drag a corner. The height follows, so the picture keeps its shape. */
  const resize = (e: React.PointerEvent, dir: 1 | -1) => {
    e.preventDefault()
    e.stopPropagation()
    const picture = e.currentTarget.parentElement!
    const box = picture.getBoundingClientRect()
    const room = picture.parentElement!.getBoundingClientRect().width
    const from = e.clientX
    const pull = b.align === "center" ? 2 : 1
    const grip = e.currentTarget as HTMLElement
    grip.setPointerCapture(e.pointerId)
    const move = (m: PointerEvent) => {
      const width = Math.round(Math.max(20, Math.min(room, box.width + (m.clientX - from) * dir * pull)))
      put({ width, ...(b.height ? { height: Math.max(1, Math.round((width * box.height) / box.width)) } : {}) }, `size:${b.id}`)
    }
    const end = () => { grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", end); grip.removeEventListener("pointercancel", end) }
    grip.addEventListener("pointermove", move)
    grip.addEventListener("pointerup", end)
    grip.addEventListener("pointercancel", end)
  }
  return (
    <span className="relative block max-w-full" style={{ width: b.width || "100%" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the size is set by the person, as in the email */}
      <img src={b.src} alt={b.alt} draggable={false} onError={() => setFailed(b.src)} className="block w-full" style={{ height: b.height || "auto", borderRadius: b.radius || undefined }} />
      {failed === b.src && <span role="alert" className="block bg-red-50 p-2 text-xs text-red-700">This picture could not be loaded. Upload it, or check the address.</span>}
      {on && ([["left-0 top-0 cursor-nwse-resize", -1], ["right-0 top-0 cursor-nesw-resize", 1], ["bottom-0 left-0 cursor-nesw-resize", -1], ["bottom-0 right-0 cursor-nwse-resize", 1]] as const).map(([at, dir]) => (
        <span key={at} data-resize={dir} title="Drag to resize" onPointerDown={(e) => resize(e, dir)} onClick={(e) => e.stopPropagation()} className={cn("absolute z-10 m-0.5 h-3.5 w-3.5 touch-none rounded-sm border-2 border-white bg-brand shadow", at)} />
      ))}
    </span>
  )
}

function TextView({ b }: { b: Words }) {
  const store = useBuilderStore()
  const st = useBuilder((s) => s.design.settings)
  const vars = useBuilder((s) => s.event.vars)
  const extensions = useMemo(() => textExtensions(Object.fromEntries(vars.map((v) => [v.key, v.label]))), [vars])
  const mine = useRef<unknown>(b.doc) // the last text this editor wrote or was given
  const id = b.id
  const [drops] = useState(() => dropProps(store, vars))
  const showTools = useCallback((editor: NonNullable<ReturnType<typeof useEditor>> | null) => store.getState().set({ editor, target: editor && { editor, plain: false } }), [store])
  const editor = useEditor({
    extensions,
    content: b.doc,
    immediatelyRender: false, // the server cannot draw it
    shouldRerenderOnTransaction: false,
    editorProps: { ...drops, attributes: { class: "eb-text outline-none", "aria-label": b.type === "heading" ? "Heading" : "Text", role: "textbox", "aria-multiline": "true" } },
    onFocus: ({ editor: e }) => showTools(e),
    onUpdate: ({ editor: e }) => {
      // Tiptap's attributes have no prototype, and React refuses to send such objects to the server
      const doc = JSON.parse(JSON.stringify(e.getJSON())) as Words["doc"]
      mine.current = doc
      store.getState().block(id, { doc } as Partial<Block>, `text:${id}`)
    },
  })
  // Undo, redo and import change the text from outside
  useEffect(() => {
    if (!editor || b.doc === mine.current) return
    mine.current = b.doc
    const { from, to } = editor.state.selection
    editor.commands.setContent(b.doc, { emitUpdate: false })
    const end = editor.state.doc.content.size
    editor.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) })
  }, [editor, b.doc])
  useEffect(() => () => { if (editor && store.getState().editor === editor) store.getState().set({ editor: null, target: null }) }, [editor, store])

  const l = wordsLook(b, st)
  return (
    <div style={{ fontFamily: l.font, fontSize: l.size, color: l.color, textAlign: l.align as "left", lineHeight: l.lineHeight, letterSpacing: l.spacing || undefined, fontWeight: l.weight, fontStyle: l.style, textDecoration: b.underline ? "underline" : undefined, overflowWrap: "anywhere", ["--eb-link" as string]: st.linkColor }}>
      <EditorContent editor={editor} />
      {editor && <VariableMenu editor={editor} vars={vars} />}
    </div>
  )
}
