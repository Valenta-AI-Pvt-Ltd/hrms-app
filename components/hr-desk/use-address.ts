"use client"

import { useTransition } from "react"
import { usePathname, useRouter } from "next/navigation"

/** Changes the address of a list. The choices live there, so a list can be shared and survives a reload. */
export function useAddress() {
  const router = useRouter()
  const path = usePathname()
  const [pending, start] = useTransition()
  /** An empty value takes a choice away. Everything except a page change starts at the first page. */
  function go(changes: Record<string, string>) {
    const next = new URLSearchParams(window.location.search)
    next.delete("page")
    next.delete("open")
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    start(() => router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false }))
  }
  return { go, pending }
}
