"use client"

import { Code, Columns2, Columns3, Heading, ImageIcon, LayoutPanelLeft, Minus, MousePointerClick, MoveVertical, PanelBottom, PanelTop, PlaySquare, Share2, Shapes, Square, Type, type LucideIcon } from "lucide-react"
import { useState } from "react"
import type { BlockType, LayoutType } from "@/lib/email-builder/design"
import { useBuilderStore, type Dragged } from "./store"
import { VariablePanel } from "./variables"

type Item = { icon: LucideIcon; name: string; what: { block: BlockType } | { layout: LayoutType } }
const CONTENT: Item[] = [
  { icon: Heading, name: "Heading", what: { block: "heading" } },
  { icon: Type, name: "Text", what: { block: "text" } },
  { icon: ImageIcon, name: "Image", what: { block: "image" } },
  { icon: MousePointerClick, name: "Button", what: { block: "button" } },
  { icon: Shapes, name: "Logo", what: { block: "logo" } },
  { icon: PlaySquare, name: "Video", what: { block: "video" } },
  { icon: Share2, name: "Social icons", what: { block: "social" } },
  { icon: Minus, name: "Divider", what: { block: "divider" } },
  { icon: MoveVertical, name: "Spacer", what: { block: "spacer" } },
  { icon: Code, name: "HTML", what: { block: "html" } },
]
const LAYOUTS: Item[] = [
  { icon: Square, name: "One column", what: { layout: "one" } },
  { icon: Columns2, name: "Two columns", what: { layout: "two" } },
  { icon: Columns3, name: "Three columns", what: { layout: "three" } },
  { icon: LayoutPanelLeft, name: "Image with text", what: { layout: "image-text" } },
  { icon: PanelTop, name: "Header", what: { layout: "header" } },
  { icon: PanelBottom, name: "Footer", what: { layout: "footer" } },
]

/** The left side: drag something onto the email, or click it to add it after what is selected. */
export function Elements({ onAdded }: { onAdded?: () => void }) {
  const [tab, setTab] = useState<"elements" | "variables">("elements")
  const tabs = (
    <div role="group" aria-label="What to add" className="sticky top-0 z-10 flex border-b border-line bg-white">
      {(["elements", "variables"] as const).map((k) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className="flex-1 border-b-2 border-transparent py-3 text-[13px] font-semibold capitalize text-muted hover:text-ink aria-pressed:border-brand aria-pressed:text-brand">{k}</button>)}
    </div>
  )
  if (tab === "variables") return <>{tabs}<VariablePanel onAdded={onAdded} /></>
  return (
    <>
    {tabs}
    <div className="space-y-5 p-4">
      <Tiles title="Content" items={CONTENT} onAdded={onAdded} />
      <Tiles title="Sections" items={LAYOUTS} onAdded={onAdded} />
      <p className="text-xs text-muted">Drag an item onto the email, or click it to add it.</p>
    </div>
    </>
  )
}

function Tiles({ title, items, onAdded }: { title: string; items: Item[]; onAdded?: () => void }) {
  const store = useBuilderStore()
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink">{title}</h2>
      <div className="grid grid-cols-2 gap-2">
        {items.map((i) => (
          <button
            key={i.name} type="button" draggable title={`Drag or click to add: ${i.name}`}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "copy"
              e.dataTransfer.setData("text/plain", i.name)
              setTimeout(() => store.getState().set({ drag: i.what as Dragged }))
            }}
            onDragEnd={() => store.getState().set({ drag: null, drop: null })}
            onClick={() => { store.getState().add(i.what); onAdded?.() }}
            className="flex cursor-grab flex-col items-center gap-1.5 rounded-xl border border-line bg-white px-1 py-3 text-xs font-medium text-ink shadow-sm hover:border-brand hover:text-brand active:cursor-grabbing"
          ><i.icon className="h-5 w-5" aria-hidden /> {i.name}</button>
        ))}
      </div>
    </section>
  )
}
