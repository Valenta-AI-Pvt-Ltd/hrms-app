"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { ChevronDown, ChevronLeft, ChevronRight, Lock, RotateCcw, SlidersHorizontal, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { isMore, SPACE_TABS, type SpaceTab } from "./space-tab-list"

// Hidden tabs are a personal choice, kept in this browser only
const KEY = "hrms.home.hiddenTabs"
const EVENT = "hrms-home-tabs"

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb)
  window.addEventListener(EVENT, cb)
  return () => {
    window.removeEventListener("storage", cb)
    window.removeEventListener(EVENT, cb)
  }
}
const read = () => localStorage.getItem(KEY) ?? ""
const save = (hidden: string[]) => {
  localStorage.setItem(KEY, hidden.join(","))
  window.dispatchEvent(new Event(EVENT))
}

/** Tab bar for the Home overview, with a "More" menu and a button that opens "Customize tabs". */
export function SpaceTabs({ active, base, waiting }: { active: SpaceTab; base: string; waiting: number }) {
  const raw = useSyncExternalStore(subscribe, read, () => "")
  const hidden = raw.split(",").filter(Boolean)
  const [open, setOpen] = useState(false)
  const current = useRef<HTMLAnchorElement>(null)
  const hrefOf = (t: SpaceTab) => (t === "activities" ? base : `${base}?tab=${t}`)
  // The tab being viewed always stays visible
  const shown = SPACE_TABS.filter((t) => t.id === "activities" || t.id === active || !hidden.includes(t.id))

  const bar = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const dragged = useRef(false)

  // The bar scrolls sideways: bring the open tab into it
  useEffect(() => {
    const tab = current.current
    const el = bar.current
    if (tab && el) el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2
  }, [active])

  // Arrows show only on the side that has more tabs. The mouse wheel scrolls the bar sideways
  useEffect(() => {
    const el = bar.current
    if (!el) return
    const update = () => setEdges({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 })
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      const max = el.scrollWidth - el.clientWidth
      if (max <= 0) return
      // At either end the page scrolls as usual
      if ((e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max - 1)) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    const ro = new ResizeObserver(update)
    ro.observe(el)
    el.addEventListener("scroll", update, { passive: true })
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => {
      ro.disconnect()
      el.removeEventListener("scroll", update)
      el.removeEventListener("wheel", onWheel)
    }
  }, [])

  const nudge = (dir: 1 | -1) => bar.current?.scrollBy({ left: dir * Math.max(160, bar.current.clientWidth * 0.6), behavior: "smooth" })

  // Click and drag with a mouse to scroll; a drag does not open the tab under the pointer
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = bar.current
    if (!el || e.pointerType !== "mouse" || e.button !== 0) return
    const startX = e.clientX
    const startLeft = el.scrollLeft
    dragged.current = false
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      if (Math.abs(dx) > 5) dragged.current = true
      if (dragged.current) el.scrollLeft = startLeft - dx
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  return (
    <>
      <nav aria-label="My space" className="flex items-center gap-1 rounded-2xl border border-brand-light/40 bg-white p-1.5">
        {edges.left && (
          <button type="button" tabIndex={-1} aria-hidden onClick={() => nudge(-1)} className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white text-ink ring-1 ring-brand-light/50 transition-colors hover:bg-brand-tint">
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
        <div className="relative min-w-0 flex-1">
        <div
          ref={bar}
          data-bar
          onPointerDown={onPointerDown}
          onClickCapture={(e) => {
            if (dragged.current) {
              e.preventDefault()
              e.stopPropagation()
              dragged.current = false
            }
          }}
          onDragStart={(e) => e.preventDefault()}
          className="relative overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <ul className="flex min-w-max gap-1">
            {shown.filter((t) => !isMore(t)).map(({ id, label }) => {
              const on = id === active
              return (
                <li key={id}>
                  <Link
                    ref={on ? current : undefined}
                    href={hrefOf(id)}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    className={cn("inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-sm transition-colors", on ? "bg-ink font-semibold text-white" : "font-medium text-ink/65 hover:bg-brand-tint/60 hover:text-ink")}
                  >
                    {label}
                    {id === "approvals" && waiting > 0 && (
                      <span className="rounded-full bg-brand px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white tabular-nums">{waiting}<span className="sr-only"> waiting for you</span></span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
          {edges.left && <span className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-white to-transparent" aria-hidden />}
          {edges.right && <span className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-white to-transparent" aria-hidden />}
        </div>
        {edges.right && (
          <button type="button" tabIndex={-1} aria-hidden onClick={() => nudge(1)} className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white text-ink ring-1 ring-brand-light/50 transition-colors hover:bg-brand-tint">
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
        <MoreTabs key={active} active={active} tabs={shown.filter(isMore)} hrefOf={hrefOf} />
        <span className="mx-0.5 h-6 w-px flex-shrink-0 bg-brand-light/40" aria-hidden />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-ink/60 transition-colors hover:bg-brand-tint/60 hover:text-ink"
          aria-label="Customize tabs"
          title="Customize tabs"
        >
          <SlidersHorizontal className="h-[18px] w-[18px]" aria-hidden />
        </button>
      </nav>

      {open && <CustomizeTabs hidden={hidden} onClose={() => setOpen(false)} />}
    </>
  )
}

/** The tabs that do not fit in the bar. Shows the name of the one that is open. */
function MoreTabs({ active, tabs, hrefOf }: { active: SpaceTab; tabs: (typeof SPACE_TABS)[number][]; hrefOf: (t: SpaceTab) => string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])
  const on = tabs.find((t) => t.id === active)
  if (!tabs.length) return null
  return (
    <div ref={ref} className="relative flex-shrink-0">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className={cn("inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-xl px-3.5 text-sm transition-colors", on ? "bg-ink font-semibold text-white" : "font-medium text-ink/65 hover:bg-brand-tint/60 hover:text-ink")}>
        {on?.label ?? "More"} <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-30 w-56 rounded-2xl border border-brand-light/40 bg-white p-1.5 shadow-[0_20px_50px_rgba(10,39,53,0.15)]">
          {tabs.map(({ id, label, icon: Icon }) => (
            <Link key={id} role="menuitem" href={hrefOf(id)} scroll={false} onClick={() => setOpen(false)} aria-current={id === active ? "page" : undefined} className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-page", id === active ? "font-semibold text-brand" : "font-medium text-ink")}>
              <Icon className="h-[18px] w-[18px] text-muted" aria-hidden /> {label}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

function CustomizeTabs({ hidden, onClose }: { hidden: string[]; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [onClose])

  const toggle = (id: string) => save(hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id])

  return createPortal(
    <div className="fixed inset-0 z-50 text-left">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="ct-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 id="ct-title" className="text-base font-semibold text-ink">Customize tabs</h2>
            <p className="text-sm text-muted">Choose which tabs show on your Home.</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-page" aria-label="Close">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <ul className="flex-1 space-y-2 overflow-y-auto bg-page/60 p-4">
          {SPACE_TABS.map(({ id, label, icon: Icon, hint }) => {
            const locked = id === "activities"
            const on = locked || !hidden.includes(id)
            return (
              <li key={id}>
                <div className={cn("flex items-center gap-3 rounded-xl border bg-white px-4 py-3", on ? "border-line" : "border-line/60")}>
                  <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg", on ? "bg-brand-tint text-brand" : "bg-page text-gray-400")} aria-hidden>
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm font-semibold", on ? "text-ink" : "text-muted")}>{label}</span>
                    <span className="block truncate text-xs text-muted">{hint}</span>
                  </span>
                  {locked ? (
                    <span className="flex h-6 w-11 items-center justify-center text-gray-400" title="Always shown">
                      <Lock className="h-4 w-4" aria-label="Always shown" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-label={`Show ${label}`}
                      onClick={() => toggle(id)}
                      className={cn("relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors", on ? "bg-brand" : "bg-gray-300")}
                    >
                      <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", on ? "translate-x-[22px]" : "translate-x-0.5")} />
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-4">
          <button
            type="button"
            onClick={() => save([])}
            disabled={hidden.length === 0}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-page hover:text-ink disabled:opacity-40"
          >
            <RotateCcw className="h-4 w-4" aria-hidden /> Show all
          </button>
          <button type="button" onClick={onClose} className="h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark">
            Done
          </button>
        </div>
      </aside>
    </div>,
    document.body
  )
}
