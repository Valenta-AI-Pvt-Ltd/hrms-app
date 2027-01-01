"use client"

import { useState } from "react"

/** Saves a file from a route, and shows the message of the route when there is none. A plain link would open the error as a page. */
export function useDownload() {
  const [busy, setBusy] = useState(false), [error, setError] = useState("")
  const get = async (url: string, done?: () => void) => {
    setBusy(true); setError("")
    try {
      const r = await fetch(url)
      if (!r.ok) { setError((await r.json().catch(() => null))?.message ?? "The file could not be made. Try again."); return }
      const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "file"), href = URL.createObjectURL(await r.blob())
      const a = document.createElement("a")
      a.href = href; a.download = name; a.click()
      setTimeout(() => URL.revokeObjectURL(href), 10_000)
      done?.()
    } catch { setError("Could not reach the server. Check your connection and try again.") } finally { setBusy(false) }
  }
  return { busy, error, get }
}
