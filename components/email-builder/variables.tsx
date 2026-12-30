"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Node } from "@tiptap/core"
import { StarterKit } from "@tiptap/starter-kit"
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react"
import { GripVertical } from "lucide-react"
import { docOf, paragraph, plain, variable, type DocNode } from "@/lib/email-builder/design"
import type { EmailVar } from "@/lib/email-templates"
import { cn } from "@/lib/utils"
import { useBuilder, useBuilderStore, type BuilderStore } from "./store"
import { Variable } from "./text-extensions"

/* Adding variables such as the first name: from the panel, by dragging, or by typing @. */

const PLAIN_ONLY = "The subject and buttons can only show plain details, not a link or a code"

/** Lets a dragged variable land between the letters. Whatever else is dragged here belongs to the canvas. */
export const dropProps = (store: BuilderStore, vars: EmailVar[]) => ({
  handleDrop: (view: Editor["view"], e: DragEvent) => {
    const s = store.getState()
    if (!s.drag) return false
    if (!("variable" in s.drag)) return true // the canvas takes it
    const key = s.drag.variable
    const at = view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos ?? view.state.selection.from
    s.set({ drag: null, drop: null, caret: null })
    if (vars.some((v) => v.key === key)) {
      view.dispatch(view.state.tr.insert(at, view.state.schema.nodes.variable.create({ key })))
      view.focus()
    } else s.set({ note: { ok: false, text: PLAIN_ONLY } })
    return true
  },
  handleDOMEvents: {
    dragover: (view: Editor["view"], e: DragEvent) => {
      const s = store.getState()
      if (!s.drag || !("variable" in s.drag)) return false
      e.preventDefault()
      e.stopPropagation()
      const at = view.posAtCoords({ left: e.clientX, top: e.clientY })
      if (at) {
        const r = view.coordsAtPos(at.pos)
        s.set({ drop: null, caret: { left: r.left, top: r.top, height: r.bottom - r.top } })
      }
      return true
    },
    dragleave: () => { store.getState().set({ caret: null }); return false },
  },
})

/** Where a dragged variable will land. */
export function DropCaret() {
  const c = useBuilder((s) => s.caret)
  return c && <div aria-hidden style={c} className="pointer-events-none fixed z-[60] w-0.5 rounded bg-brand ring-2 ring-brand/30" />
}

/** The left panel's list. */
export function VariablePanel({ onAdded }: { onAdded?: () => void }) {
  const store = useBuilderStore()
  const event = useBuilder((s) => s.event)
  const [q, setQ] = useState("")
  const found = event.vars.filter((v) => `${v.label} ${v.key}`.toLowerCase().includes(q.trim().toLowerCase()))
  const add = (v: EmailVar) => {
    const { target, set, add: addBlock } = store.getState()
    if (target?.plain && v.kind) return set({ note: { ok: false, text: PLAIN_ONLY } })
    if (target && !target.editor.isDestroyed) target.editor.chain().focus().insertContent({ type: "variable", attrs: { key: v.key } }).run()
    else addBlock({ variable: v.key })
    onAdded?.()
  }
  return (
    <div className="space-y-3 p-4">
      <p className="text-[13px] text-muted">Filled in for each person when the email is sent. <b className="font-semibold text-ink">Click</b> to add it where your cursor is, or <b className="font-semibold text-ink">drag</b> it into the text.</p>
      {event.vars.length > 6 && <input aria-label="Search variables" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className="h-9 w-full rounded-lg border border-gray-300 px-2.5 text-[13px] focus:border-brand focus:outline-none" />}
      <ul className="space-y-1.5">
        {found.map((v) => (
          <li key={v.key}>
            <button
              type="button" draggable data-variable-tile={v.key} title={`Click or drag to add: ${v.label}`}
              onMouseDown={(e) => { if (e.detail > 1) e.preventDefault() }}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "copy"
                e.dataTransfer.setData("text/plain", v.label)
                setTimeout(() => store.getState().set({ drag: { variable: v.key } }))
              }}
              onDragEnd={() => store.getState().set({ drag: null, drop: null, caret: null })}
              onClick={() => add(v)}
              className="group flex w-full cursor-grab items-center gap-2 rounded-lg border border-line bg-white px-2 py-2 text-left shadow-sm hover:border-brand hover:bg-brand-tint active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4 flex-shrink-0 text-gray-400 group-hover:text-brand" aria-hidden />
              <span className="min-w-0"><span className="block text-[13px] font-semibold text-ink">{v.label}{v.required && <span className="font-normal text-muted"> (needed)</span>}</span><span className="block truncate text-xs text-muted">{v.kind === "html" ? "A list made by the app" : `Example: ${v.sample}`}</span></span>
            </button>
          </li>
        ))}
        {!found.length && <li className="py-4 text-center text-[13px] text-muted">Nothing matches</li>}
      </ul>
      <p className="text-xs text-muted">Quick way: type <kbd className="rounded border border-line bg-page px-1.5 py-0.5 font-semibold text-ink">@</kbd> in any text and choose from the list.</p>
    </div>
  )
}

const TYPED = /(?:^|[\s(,\ufffc])(@([a-z][a-z ]{0,24})?)$|(\{\{?([a-z_ ]{0,24}))$/i

/** Opens at the cursor after @ or {{. Arrow keys and Enter work too. */
export function VariableMenu({ editor, vars }: { editor: Editor; vars: EmailVar[] }) {
  const [picked, setPicked] = useState({ query: "", index: 0 })
  const [closed, setClosed] = useState(-1) // the place where Escape was pressed
  const open = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection } = e.state
      if (!e.isInitialized || !e.isFocused || !selection.empty) return null
      const { $from, from } = selection
      const m = TYPED.exec($from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc"))
      if (!m) return null
      const start = from - (m[1] ?? m[3]).length
      const r = e.view.coordsAtPos(start)
      return { start, end: from, query: (m[2] ?? m[4] ?? "").toLowerCase().replaceAll("_", " "), left: r.left, top: r.bottom, above: r.top }
    },
  })
  const found = open && open.start !== closed ? vars.filter((v) => `${v.label} ${v.key.replaceAll("_", " ")}`.toLowerCase().includes(open.query)) : []
  const index = open && picked.query === open.query ? Math.min(picked.index, found.length - 1) : 0
  const pick = (v: EmailVar) => {
    if (open) editor.chain().focus().deleteRange({ from: open.start, to: open.end }).insertContent({ type: "variable", attrs: { key: v.key } }).run()
  }
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keys.current = (e) => {
      if (!open || !found.length) return
      const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
      if (by) setPicked({ query: open.query, index: (index + by + found.length) % found.length })
      else if (e.key === "Enter" || e.key === "Tab") pick(found[index])
      else if (e.key === "Escape") setClosed(open.start)
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  })
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener("keydown", on, true)
    return () => window.removeEventListener("keydown", on, true)
  }, [])

  if (!open || !found.length) return null
  const up = open.top + 280 > window.innerHeight
  return createPortal(
    <ul
      data-variable-menu role="listbox" aria-label="Variables"
      style={{ left: Math.min(open.left, window.innerWidth - 270), ...(up ? { bottom: window.innerHeight - open.above + 6 } : { top: open.top + 6 }) }}
      className="fixed z-[80] max-h-64 w-64 overflow-y-auto rounded-xl border border-line bg-white p-1.5 text-ink shadow-xl"
    >
      {found.map((v, i) => (
        <li
          key={v.key} role="option" aria-selected={i === index} ref={(e) => { if (i === index) e?.scrollIntoView({ block: "nearest" }) }}
          onMouseDown={(e) => { e.preventDefault(); pick(v) }}
          className={cn("cursor-pointer rounded-lg px-2.5 py-1.5 hover:bg-page", i === index && "bg-brand-tint")}
        ><span className="block text-[13px] font-semibold">{v.label}</span>{v.kind !== "html" && <span className="block truncate text-xs text-muted">Example: {v.sample}</span>}</li>
      ))}
    </ul>,
    document.body
  )
}

const OneLine = Node.create({ name: "doc", topNode: true, content: "paragraph" })

const toDoc = (text: string, vars: EmailVar[]): DocNode => {
  const parts: DocNode[] = []
  let at = 0
  for (const m of text.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)) {
    if (!vars.some((v) => v.key === m[1])) continue // stays as text, so the check can name it
    if (m.index > at) parts.push(plain(text.slice(at, m.index)))
    parts.push(variable(m[1]))
    at = m.index + m[0].length
  }
  if (at < text.length) parts.push(plain(text.slice(at)))
  return docOf(paragraph(...parts))
}

/** A one-line text field that shows variables by name. Outside it is still a plain text with {{first_name}}. */
export function VariableInput({ label, value, max, placeholder, onChange }: { label: string; value: string; max: number; placeholder?: string; onChange: (s: string) => void }) {
  const store = useBuilderStore()
  const all = useBuilder((s) => s.event.vars)
  const vars = useMemo(() => all.filter((v) => !v.kind), [all])
  const extensions = useMemo(() => [
    OneLine,
    StarterKit.configure({ document: false, heading: false, blockquote: false, code: false, codeBlock: false, horizontalRule: false, dropcursor: false, gapcursor: false, trailingNode: false, undoRedo: false, bold: false, italic: false, strike: false, underline: false, link: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, hardBreak: false }),
    Variable.configure({ labels: Object.fromEntries(vars.map((v) => [v.key, v.label])) }),
  ], [vars])
  const mine = useRef(value)
  const changed = useRef(onChange)
  useEffect(() => { changed.current = onChange })
  const [props] = useState(() => dropProps(store, vars))
  const editor = useEditor({
    extensions,
    content: toDoc(value, vars),
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      ...props,
      attributes: { class: "outline-none whitespace-pre-wrap break-words", role: "textbox", "aria-label": label },
      handleKeyDown: (_, e) => e.key === "Enter",
      transformPastedText: (t) => t.replace(/\s+/g, " "),
    },
    onFocus: ({ editor: e }) => store.getState().set({ target: { editor: e, plain: true } }),
    onUpdate: ({ editor: e }) => {
      const text = e.getText()
      if (text.length > max) return void e.commands.setContent(toDoc(mine.current, vars), { emitUpdate: false })
      mine.current = text
      changed.current(text)
    },
  })
  useEffect(() => {
    if (!editor || value === mine.current) return
    mine.current = value
    editor.commands.setContent(toDoc(value, vars), { emitUpdate: false })
  }, [editor, value, vars])
  useEffect(() => () => { if (editor && store.getState().target?.editor === editor) store.getState().set({ target: null }) }, [editor, store])
  return (
    <div className="relative min-h-9 w-full min-w-0 cursor-text rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-[13px] leading-[22px] text-ink focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20" onClick={() => editor && !editor.isFocused && editor.commands.focus("end")}>
      {!value && placeholder && <span aria-hidden className="pointer-events-none absolute text-gray-400">{placeholder}</span>}
      <EditorContent editor={editor} />
      {editor && <VariableMenu editor={editor} vars={vars} />}
    </div>
  )
}
