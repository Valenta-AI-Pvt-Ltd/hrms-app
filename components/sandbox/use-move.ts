"use client"

import { useState, useTransition } from "react"

/**
 * Goes into or out of a sandbox. The new page is loaded from scratch, so nothing the browser kept from one
 * company can show in the other. `pending` stays on until that page arrives.
 */
export function useMove() {
  const [busy, start] = useTransition()
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = (action: () => Promise<{ ok: boolean; message?: string; data?: string }>) =>
    start(async () => {
      setError(null)
      const r = await action().catch(() => ({ ok: false, message: "Could not reach the server. Check your connection and try again.", data: undefined }))
      if (!r.ok || !r.data) return setError(r.message ?? "Could not switch. Please try again.")
      setLeaving(true)
      window.location.assign(r.data)
    })
  return { pending: busy || leaving, error, go }
}
