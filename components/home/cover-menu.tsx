"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Eye, MoreHorizontal, Printer, SlidersHorizontal } from "lucide-react"

/** The "..." on the cover of Home and of a profile. On somebody else's profile (for HR) it only prints. */
export function CoverMenu({ base, employeeId, isSelf = true }: { base: string; employeeId: string | null; isSelf?: boolean }) {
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

  const items = [
    ...(isSelf
      ? [
          { label: "View profile", href: `${base}/me`, icon: Eye },
          { label: "Personal preferences", href: `${base}/settings/preferences`, icon: SlidersHorizontal },
        ]
      : []),
    ...(employeeId ? [{ label: "Print profile", href: `${base}/people/${employeeId}/print`, icon: Printer }] : []),
  ]

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="More options"
        className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-ink shadow-sm hover:bg-brand-tint"
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-30 w-60 rounded-xl border border-line bg-white p-1.5 text-left shadow-xl">
          {items.map(({ label, href, icon: Icon }) => (
            // Not loaded ahead: every opening of the print page is recorded
            <Link key={label} href={href} prefetch={false} role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-ink hover:bg-page">
              <Icon className="h-[18px] w-[18px] text-muted" aria-hidden /> {label}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
