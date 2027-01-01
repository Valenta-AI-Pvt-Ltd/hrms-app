"use client"

import { useEffect, useState } from "react"
import type { PayrollResult } from "@/server/payroll/guard"

type Answer<T> = { key: string; data?: T; error?: string; fields?: Record<string, string> }

/** Asks the server for a preview half a second after the last change. `key` is null while the form is not complete. */
export function usePreview<T>(key: string | null, ask: (input: unknown) => Promise<PayrollResult<T>>) {
  const [answer, setAnswer] = useState<Answer<T> | null>(null)
  useEffect(() => {
    if (!key) return
    let stale = false
    const timer = setTimeout(async () => {
      const r = await ask(JSON.parse(key)).catch(() => ({ ok: false as const, message: "Could not reach the server", fieldErrors: undefined }))
      if (!stale) setAnswer(r.ok ? { key, data: r.data } : { key, error: r.message, fields: r.fieldErrors })
    }, 500)
    return () => { stale = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds everything that is sent
  }, [key])
  const current = key && answer?.key === key ? answer : null
  return { data: current?.data, error: current?.error, fields: current?.fields, loading: !!key && !current }
}
