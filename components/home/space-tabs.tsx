"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { Lock, RotateCcw, SlidersHorizontal, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { SPACE_TABS, type SpaceTab } from "./space-tab-list"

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

/** Tab bar for the Home overview, with a button that opens "Customize tabs". */
export function SpaceTabs({ active, base }: { active: SpaceTab; base: string }) {
  const raw = useSyncExternalStore(subscribe, read, () => "")
  const hidden = raw.split(",").filter(Boolean)
  const [open, setOpen] = useState(false)
  const hrefOf = (t: SpaceTab) => (t === "activities" ? base : `${base}?tab=${t}`)
  // The tab being viewed always stays visible
  const shown = SPACE_TABS.filter((t) => t.id === "activities" || t.id === active || !hidden.includes(t.id))

  return (
    <>
      <nav aria-label="My space" className="flex items-center rounded-xl border border-line bg-white pl-2 pr-2 shadow-sm">
        <div className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ul className="flex min-w-max">
            {shown.map(({ id, label, icon: Icon }) => {
              const on = id === active
              return (
                <li key={id}>
                  <Link
                    href={hrefOf(id)}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    className={cn("relative inline-flex h-12 items-center gap-2 px-3.5 text-sm", on ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink")}
                  >
                    <Icon className={cn("h-4 w-4", on && "text-brand")} aria-hidden /> {label}
                    {on && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-brand" aria-hidden />}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
        <span className="mx-1 h-6 w-px flex-shrink-0 bg-line" aria-hidden />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-muted hover:bg-page hover:text-ink"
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
