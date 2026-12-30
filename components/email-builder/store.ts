"use client"

import { createContext, useContext } from "react"
import { createStore, useStore } from "zustand"
import type { Editor } from "@tiptap/react"
import { docOf, newBlock, newLayout, paragraph, textBlock, variable, type Block, type BlockType, type Design, type LayoutType, type Row } from "@/lib/email-builder/design"
import { duplicateId, insertBlock, insertRow, moveBlock, moveRow, nudge, patchBlock, patchRow, removeId, rowOf, type Target } from "@/lib/email-builder/edit"
import type { EmailEvent } from "@/lib/email-templates"

/* The state of the open builder: the email, what is selected, undo steps and what is being dragged. */

export type Dragged = { block: BlockType } | { layout: LayoutType } | { variable: string } | { moveBlock: string } | { moveRow: string }
type Step = { design: Design; subject: string }
export type Content = { name: string; description: string; subject: string; design: Design }
export type Note = { ok: boolean; text: string }

export type BuilderState = Content & {
  event: EmailEvent
  company: string
  selected: string | null // a block or a row
  mobile: boolean
  past: Step[]
  future: Step[]
  tag: string // what the last change was, so that typing a word is one undo step
  tagAt: number
  seq: number // goes up with every change; the autosave watches it
  editor: Editor | null // the text being edited, for the toolbar
  drag: Dragged | null
  drop: Target | null
  caret: { left: number; top: number; height: number } | null // where a dragged variable will land
  target: { editor: Editor; plain: boolean } | null // the text with the cursor; plain: the subject or a button
  note: Note | null
  set: (p: Partial<Pick<BuilderState, "selected" | "mobile" | "editor" | "drag" | "drop" | "caret" | "target" | "note">>) => void
  write: (p: Partial<Pick<Content, "name" | "description" | "subject">>) => void
  change: (next: Design, tag?: string, selected?: string | null) => void
  block: (id: string, patch: Partial<Block>, tag?: string) => void
  row: (id: string, patch: Partial<Row>, tag?: string) => void
  add: (what: { block: BlockType } | { layout: LayoutType } | { variable: string }, at?: Target) => void
  remove: (id: string) => void
  copy: (id: string) => void
  move: (id: string, by: -1 | 1) => void
  dropHere: () => void
  undo: () => void
  redo: () => void
  load: (d: Design, subject?: string) => void
}

const SAME_STEP_MS = 1200
const MAX_STEPS = 100

export const createBuilder = (start: Content & { event: EmailEvent; company: string }) =>
  createStore<BuilderState>()((set, get) => {
    const step = (next: Partial<Step>, tag = "") => {
      const s = get()
      const same = !!tag && tag === s.tag && Date.now() - s.tagAt < SAME_STEP_MS
      set({ ...next, past: same ? s.past : [...s.past.slice(-MAX_STEPS + 1), { design: s.design, subject: s.subject }], future: [], tag, tagAt: Date.now(), seq: s.seq + 1 })
    }
    const change: BuilderState["change"] = (design, tag, selected) => {
      if (design !== get().design) step({ design }, tag)
      if (selected !== undefined) set({ selected })
    }
    const go = (from: "past" | "future", to: "past" | "future") => {
      const s = get()
      const last = s[from].at(-1)
      if (!last) return
      const kept = s.selected && rowOf(last.design, s.selected) ? s.selected : null
      set({ ...last, [from]: s[from].slice(0, -1), [to]: [...s[to], { design: s.design, subject: s.subject }], tag: "", seq: s.seq + 1, selected: kept })
    }
    return {
      ...start,
      selected: null, mobile: false, past: [], future: [], tag: "", tagAt: 0, seq: 0, editor: null, drag: null, drop: null, caret: null, target: null, note: null,
      // Selecting something else means the cursor is no longer in the old text
      set: (p) => set("selected" in p && !("target" in p) ? { ...p, target: null } : p),
      write: (p) => (p.subject !== undefined ? step({ subject: p.subject }, "subject") : set({ ...p, seq: get().seq + 1 })),
      change,
      block: (id, patch, tag) => change(patchBlock(get().design, id, patch), tag),
      row: (id, patch, tag) => change(patchRow(get().design, id, patch), tag),
      add: (what, at) => {
        const { design, selected } = get()
        const here = selected ? rowOf(design, selected) : undefined
        const below = here ? design.rows.indexOf(here) + 1 : design.rows.length
        if ("layout" in what) {
          const row = newLayout(what.layout)
          const end = what.layout === "header" ? 0 : what.layout === "footer" ? design.rows.length : below
          return change(insertRow(design, row, at && "at" in at ? at.at : end), "", row.id)
        }
        const block = "variable" in what ? textBlock(docOf(paragraph(variable(what.variable)))) : newBlock(what.block)
        // Without a place: right after the selected block, else in the selected section, else at the end
        const col = here?.cols.findIndex((c) => c.blocks.some((b) => b.id === selected)) ?? -1
        const target: Target = at ?? (here ? { row: here.id, col: Math.max(col, 0), index: col >= 0 ? here.cols[col].blocks.findIndex((b) => b.id === selected) + 1 : here.cols[0].blocks.length } : { at: design.rows.length })
        change(insertBlock(design, block, target), "", block.id)
      },
      remove: (id) => change(removeId(get().design, id), "", null),
      copy: (id) => {
        const r = duplicateId(get().design, id)
        change(r.design, "", r.id)
      },
      move: (id, by) => change(nudge(get().design, id, by)),
      dropHere: () => {
        const { drag, drop, design } = get()
        set({ drag: null, drop: null })
        if (!drag || !drop) return
        if ("moveBlock" in drag) change(moveBlock(design, drag.moveBlock, drop), "", drag.moveBlock)
        else if (!("moveRow" in drag)) get().add(drag, drop)
        else if ("at" in drop) change(moveRow(design, drag.moveRow, drop.at), "", drag.moveRow)
      },
      undo: () => go("past", "future"),
      redo: () => go("future", "past"),
      load: (design, subject = get().subject) => {
        step({ design, subject })
        set({ selected: null })
      },
    }
  })

export type BuilderStore = ReturnType<typeof createBuilder>
export const BuilderContext = createContext<BuilderStore | null>(null)
export const useBuilderStore = () => useContext(BuilderContext)!
export const useBuilder = <T,>(pick: (s: BuilderState) => T) => useStore(useBuilderStore(), pick)
