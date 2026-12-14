"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Building2, Home, LogOut } from "lucide-react"
import { checkIn, checkOut } from "@/server/actions/attendance"
import { useNow } from "@/components/attendance/attendance-time"
import { cn } from "@/lib/utils"
import type { DayStatus } from "@/server/my-space"
import { STATUS_TEXT } from "./status"

type Props = {
  orgSlug: string
  code: string
  name: string
  designation: string | null
  today: { checkIn: string | null; checkOut: string | null; status: DayStatus }
}

const initialsOf = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()

/** Big avatar, today's status, a live timer and the check-in or check-out button. */
export function ProfileCard({ orgSlug, code, name, designation, today }: Props) {
  const router = useRouter()
  const now = useNow(1000)
  const [pending, start] = useTransition()
  const [message, setMessage] = useState("")

  function run(fn: () => Promise<{ ok: boolean; message?: string }>) {
    setMessage("")
    start(async () => {
      const res = await fn()
      if (!res.ok) setMessage(res.message ?? "Something went wrong")
      router.refresh()
    })
  }

  const live = !!today.checkIn && !today.checkOut
  const ms = today.checkIn
    ? (today.checkOut ? new Date(today.checkOut).getTime() : now?.getTime() ?? new Date(today.checkIn).getTime()) - new Date(today.checkIn).getTime()
    : 0
  const t = Math.max(0, Math.floor(ms / 1000))
  const parts = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map((n) => String(n).padStart(2, "0"))
  const st = STATUS_TEXT[today.status]

  return (
    <section aria-label="You" className="rounded-xl border border-line bg-white px-5 pb-5 pt-0 text-center shadow-sm">
      <span className="relative mx-auto -mt-12 flex h-24 w-24 items-center justify-center rounded-2xl bg-brand-tint text-2xl font-semibold text-brand ring-4 ring-white shadow-sm" aria-hidden>
        {initialsOf(name)}
        <span className={cn("absolute -bottom-1 -right-1 h-5 w-5 rounded-full ring-4 ring-white", st.dot)} />
      </span>
      <p className="mt-3 text-base font-semibold text-ink">
        <span className="font-normal text-muted">{code} · </span>
        {name}
      </p>
      {designation && <p className="text-sm text-muted">{designation}</p>}
      <p className={cn("mt-2 text-sm font-semibold", st.text)}>{st.label}</p>

      {/* Timer */}
      <div className="mt-3 flex items-center justify-center gap-1.5" aria-label={`Worked today ${parts.join(":")}`} suppressHydrationWarning>
        {parts.map((p, i) => (
          <span key={i} className="flex items-center gap-1.5">
            {i > 0 && <span className="font-semibold text-muted" aria-hidden>:</span>}
            <span
              className={cn(
                "flex h-11 w-12 items-center justify-center rounded-lg text-lg font-semibold tabular-nums",
                live ? "bg-ink text-white" : today.checkIn ? "bg-brand-tint text-brand-dark" : "bg-page text-gray-400"
              )}
              suppressHydrationWarning
            >
              {p}
            </span>
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] uppercase tracking-wider text-muted">{live ? "Working now" : today.checkOut ? "Worked today" : "Hours today"}</p>

      {/* Action */}
      <div className="mt-4">
        {!today.checkIn && today.status !== "leave" && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => checkIn(orgSlug, "office"))}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
            >
              <Building2 className="h-4 w-4" aria-hidden /> Check in
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => checkIn(orgSlug, "wfh"))}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"
            >
              <Home className="h-4 w-4" aria-hidden /> From home
            </button>
          </div>
        )}
        {live && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => checkOut(orgSlug))}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" aria-hidden /> {pending ? "Checking out…" : "Check out"}
          </button>
        )}
        {today.checkOut && <p className="text-sm text-muted">You&apos;re done for today. See you tomorrow.</p>}
        {message && <p role="alert" className="mt-2 text-sm text-red-600">{message}</p>}
      </div>
    </section>
  )
}
