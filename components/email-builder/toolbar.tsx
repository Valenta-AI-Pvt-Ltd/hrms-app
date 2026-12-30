"use client"

import { useState } from "react"
import { useEditorState, type Editor } from "@tiptap/react"
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, Highlighter, Italic, Link2, List, ListOrdered, Redo2, RemoveFormatting, Strikethrough, Underline, Undo2 } from "lucide-react"
import { FONT_NAMES, isLink } from "@/lib/email-builder/design"
import { findBlock } from "@/lib/email-builder/edit"
import { cn } from "@/lib/utils"
import { useBuilder } from "./store"
import { input, Popover, tool, VariablePicker } from "./ui"

const SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 42, 48]
const COLORS = ["#0a2735", "#4b5563", "#9ca3af", "#ffffff", "#3a5a8c", "#2563eb", "#0d9488", "#16a34a", "#ca8a04", "#ea580c", "#dc2626", "#9333ea"]
const Line = () => <span aria-hidden className="mx-1 h-5 w-px flex-shrink-0 bg-line" />

/** Formats the selected words. With nothing selected it applies to what is typed next. */
export function Toolbar() {
  // Only for the selected text, never for one that was edited before
  const editor = useBuilder((s) => (s.selected && "doc" in (findBlock(s.design, s.selected) ?? {}) ? s.editor : null))
  const undo = useBuilder((s) => s.undo)
  const redo = useBuilder((s) => s.redo)
  const canUndo = useBuilder((s) => s.past.length > 0)
  const canRedo = useBuilder((s) => s.future.length > 0)
  return (
    <div role="toolbar" aria-label="Text formatting" className="flex min-h-11 flex-wrap items-center gap-0.5 border-b border-line bg-white px-3 py-1">
      <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={undo} className={tool}><Undo2 aria-hidden /></button>
      <button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!canRedo} onClick={redo} className={tool}><Redo2 aria-hidden /></button>
      <Line />
      {editor ? <Formatting editor={editor} /> : <p className="px-1.5 text-[13px] text-muted">Click a text in the email to format it. Type @ in it to add a variable.</p>}
    </div>
  )
}

function Formatting({ editor }: { editor: Editor }) {
  const vars = useBuilder((s) => s.event.vars)
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const style = e.getAttributes("textStyle")
      return {
        bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"), bullets: e.isActive("bulletList"), numbers: e.isActive("orderedList"),
        link: (e.getAttributes("link").href as string) ?? "", font: ((style.fontFamily as string) ?? "").replace(/["']/g, ""), size: (style.fontSize as string) ?? "", color: (style.color as string) ?? "", mark: (style.backgroundColor as string) ?? "",
        left: e.isActive({ textAlign: "left" }), center: e.isActive({ textAlign: "center" }), right: e.isActive({ textAlign: "right" }), justify: e.isActive({ textAlign: "justify" }),
      }
    },
  })
  const cmd = () => editor.chain().focus()
  // mousedown is stopped so that the words stay selected
  const toggle = (title: string, on: boolean, icon: React.ReactNode, act: () => void) => (
    <button key={title} type="button" title={title} aria-label={title} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={act} className={tool}>{icon}</button>
  )
  const pick = "h-8 rounded-md border border-line bg-white px-1.5 text-[13px] text-ink focus:border-brand focus:outline-none"
  return (
    <>
      <select aria-label="Font" title="Font" value={s.font} onChange={(e) => (e.target.value ? cmd().setFontFamily(e.target.value).run() : cmd().unsetFontFamily().run())} className={cn(pick, "w-28")}>
        <option value="">Font</option>
        {FONT_NAMES.map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
      <select aria-label="Text size" title="Text size" value={s.size} onChange={(e) => (e.target.value ? cmd().setFontSize(e.target.value).run() : cmd().unsetFontSize().run())} className={cn(pick, "w-16")}>
        <option value="">Size</option>
        {[...new Set([...SIZES.map((n) => `${n}px`), ...(s.size ? [s.size] : [])])].map((n) => <option key={n} value={n}>{n.replace("px", "")}</option>)}
      </select>
      <Line />
      {toggle("Bold (Ctrl+B)", s.bold, <Bold aria-hidden />, () => cmd().toggleBold().run())}
      {toggle("Italic (Ctrl+I)", s.italic, <Italic aria-hidden />, () => cmd().toggleItalic().run())}
      {toggle("Underline (Ctrl+U)", s.underline, <Underline aria-hidden />, () => cmd().toggleUnderline().run())}
      {toggle("Strikethrough", s.strike, <Strikethrough aria-hidden />, () => cmd().toggleStrike().run())}
      <Swatches title="Text colour" icon={<Baseline aria-hidden style={{ color: s.color || undefined }} />} value={s.color} onPick={(c) => (c ? cmd().setColor(c).run() : cmd().unsetColor().run())} />
      <Swatches title="Highlight colour" icon={<Highlighter aria-hidden style={{ color: s.mark || undefined }} />} value={s.mark} onPick={(c) => (c ? cmd().setBackgroundColor(c).run() : cmd().unsetBackgroundColor().run())} />
      <Line />
      {toggle("Align left", s.left, <AlignLeft aria-hidden />, () => cmd().setTextAlign("left").run())}
      {toggle("Align center", s.center, <AlignCenter aria-hidden />, () => cmd().setTextAlign("center").run())}
      {toggle("Align right", s.right, <AlignRight aria-hidden />, () => cmd().setTextAlign("right").run())}
      {toggle("Justify", s.justify, <AlignJustify aria-hidden />, () => cmd().setTextAlign("justify").run())}
      <Line />
      {toggle("Bulleted list", s.bullets, <List aria-hidden />, () => cmd().toggleBulletList().run())}
      {toggle("Numbered list", s.numbers, <ListOrdered aria-hidden />, () => cmd().toggleOrderedList().run())}
      <Popover title="Link" icon={<Link2 aria-hidden />} className={cn(tool, s.link && "bg-brand-tint text-brand-dark")} keepFocus>
        {(close) => <LinkForm editor={editor} now={s.link} close={close} />}
      </Popover>
      {toggle("Clear formatting", false, <RemoveFormatting aria-hidden />, () => cmd().unsetAllMarks().unsetTextAlign().run())}
      <Line />
      <VariablePicker vars={vars} text="Variable" className={cn(tool, "px-2 font-medium text-brand")} keepFocus onPick={(key) => cmd().insertContent({ type: "variable", attrs: { key } }).run()} />
    </>
  )
}

function Swatches({ title, icon, value, onPick }: { title: string; icon: React.ReactNode; value: string; onPick: (c: string) => void }) {
  return (
    <Popover title={title} icon={icon} keepFocus>
      {(close) => (
        <div className="space-y-2.5 p-1">
          <div className="grid grid-cols-6 gap-2">
            {COLORS.map((c) => <button key={c} type="button" title={c} aria-label={c} aria-pressed={value === c} onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(c); close() }} style={{ background: c }} className="h-8 rounded-lg border border-line hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-brand aria-pressed:ring-offset-1" />)}
          </div>
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <label className="flex items-center gap-2">Other <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#3a5a8c"} onChange={(e) => onPick(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-line bg-white" /></label>
            <button type="button" onClick={() => { onPick(""); close() }} className="font-medium text-brand hover:underline">No colour</button>
          </div>
        </div>
      )}
    </Popover>
  )
}

function LinkForm({ editor, now, close }: { editor: Editor; now: string; close: () => void }) {
  const [url, setUrl] = useState(now)
  const links = useBuilder((s) => s.event.vars).filter((v) => v.kind === "link")
  const [error, setError] = useState("")
  const empty = editor.state.selection.empty && !now
  const save = (raw: string) => {
    const typed = raw.trim()
    const href = isLink(typed) ? typed : typed.includes("@") && isLink(`mailto:${typed}`) ? `mailto:${typed}` : `https://${typed}`
    if (!typed || !isLink(href)) return setError("Type a web address, such as https://example.com")
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run()
    close()
  }
  if (empty) return <p className="p-2 text-[13px] text-muted">Select the words that should be a link first.</p>
  return (
    <div className="space-y-2.5 p-1">
      <label className="block text-xs font-medium text-muted">Link address<input autoFocus value={url} placeholder="https://" onChange={(e) => { setUrl(e.target.value); setError("") }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(url) } }} className={cn(input, "mt-1")} /></label>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-3 text-[13px] font-medium">
        <button type="button" onClick={() => save(url)} className="h-8 rounded-lg bg-brand px-3 text-white hover:bg-brand-dark">Apply</button>
        {now && <button type="button" onClick={() => { editor.chain().focus().extendMarkRange("link").unsetLink().run(); close() }} className="text-red-600 hover:underline">Remove link</button>}
        {links.map((v) => <button key={v.key} type="button" onClick={() => save(`{{${v.key}}}`)} className="text-brand hover:underline">Use “{v.label}”</button>)}
      </div>
    </div>
  )
}
