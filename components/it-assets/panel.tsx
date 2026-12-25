"use client"

import { useEffect, useRef } from "react"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"

/** The browser's own modal: keeps focus inside, closes with Escape. side: on the right, one standard width for every side panel; wide only widens a centred one. */
export function Panel({ title, side = false, wide = false, busy = false, onClose, children }: {
  title: string
  side?: boolean
  wide?: boolean
  busy?: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    d?.showModal()
    const before = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      d?.close()
      document.body.style.overflow = before
    }
  }, [])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
      onMouseDown={(e) => side && e.target === e.currentTarget && onClose()}
      className={cn(
        "overflow-hidden bg-white text-left text-ink shadow-xl backdrop:bg-ink/40",
        side ? "m-0 ml-auto h-dvh max-h-none w-[42rem] max-w-[92vw]" : cn("m-auto max-h-[92dvh] w-[calc(100vw-1.5rem)] rounded-2xl", wide ? "max-w-5xl" : "max-w-lg")
      )}
    >
      {/* It scrolls inside, so the scrollbar never cuts the rounded corners */}
      <div className={cn("overflow-y-auto overscroll-contain p-5 [scrollbar-width:thin]", side ? "h-full" : "max-h-[92dvh]")}>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-page text-ink hover:bg-line disabled:opacity-60">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export const fieldCls = "mt-1.5 h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm font-normal text-ink placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-page disabled:text-muted"
export const mainBtn = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-brand px-4 text-[13px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60 [&>svg]:h-4 [&>svg]:w-4"
export const plainBtn = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-white px-4 text-[13px] font-semibold text-ink hover:border-brand hover:text-brand disabled:opacity-60 [&>svg]:h-4 [&>svg]:w-4"

export function Field({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block text-[13px] font-semibold text-ink">
      {label}
      {children}
    </label>
  )
}

/** Shown after saving, because the new row may be somewhere else in the list. */
export function Saved({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="space-y-4">
      <p role="status" className="text-sm text-ink">{text}</p>
      <button type="button" autoFocus onClick={onClose} className={mainBtn}>Close</button>
    </div>
  )
}

export function FormButtons({ pending, label, onClose }: { pending: boolean; label: string; onClose: () => void }) {
  return (
    <div className="flex gap-2.5">
      <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : label}</button>
      <button type="button" disabled={pending} onClick={onClose} className={plainBtn}>Cancel</button>
    </div>
  )
}
