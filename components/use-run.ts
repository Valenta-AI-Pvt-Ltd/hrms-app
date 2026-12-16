"use client"

import { useState, useTransition } from "react"

type Result = { ok: boolean; message?: string }
const FAILED = "Could not reach the server. Check your connection and try again."

/** Runs a server action and keeps its message. `done` runs only when it worked. */
export function useRun() {
  const [pending, start] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const run = (action: () => Promise<Result>, done?: () => void) =>
    start(async () => {
      setMessage(null)
      const r = await action().catch((): Result => ({ ok: false, message: FAILED }))
      setMessage({ ok: r.ok, text: r.message ?? (r.ok ? "Saved" : "Something went wrong") })
      if (r.ok) done?.()
    })
  return { pending, message, run }
}
