"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { AuthShell, primaryButtonClass } from "@/components/auth/auth-shell"
import { useMove } from "@/components/sandbox/use-move"
import { leaveClosedSandboxAction } from "@/server/actions/sandbox"

/** Where an admin lands whose sandbox was archived or reset while they were in it. Goes on by itself. */
export default function SandboxClosedPage() {
  const { error, go } = useMove()
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    go(leaveClosedSandboxAction)
  }, [go])
  return (
    <AuthShell>
      <h1 className="text-2xl font-semibold text-ink">This sandbox was closed</h1>
      <p className="mt-2 text-sm text-muted">A Super Admin archived or reset it. Your real company was not changed.</p>
      {error ? (
        <>
          <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>
          <Link href="/login" className={`${primaryButtonClass} mt-4 flex items-center justify-center`}>Go to sign in</Link>
        </>
      ) : <p role="status" className="mt-4 text-sm font-medium text-ink">Taking you back to your company…</p>}
    </AuthShell>
  )
}
