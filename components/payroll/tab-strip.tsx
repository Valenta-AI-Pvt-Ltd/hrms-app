"use client"

import { useEffect, useRef, type ReactNode } from "react"

/** The payroll tabs. On a phone they are one row that scrolls, and the open tab is always in view. */
export function TabStrip({ page, children }: { page: string; children: ReactNode }) {
  const strip = useRef<HTMLElement>(null)
  useEffect(() => {
    const box = strip.current, tab = box?.querySelector<HTMLElement>("[aria-current=page]")
    if (box && tab) box.scrollLeft = tab.offsetLeft - (box.clientWidth - tab.offsetWidth) / 2
  }, [page])
  return (
    <nav ref={strip} aria-label="Payroll" className="relative max-w-full self-start overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none]">
      <ul className="flex lg:flex-wrap">{children}</ul>
    </nav>
  )
}
