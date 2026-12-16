"use client"

import { useState, useTransition } from "react"
import { CheckCircle2, Lock, LockKeyhole } from "lucide-react"
import { changePassword } from "@/server/actions/account"
import { PasswordField } from "@/components/auth/fields"
import { cn } from "@/lib/utils"

/** 0 to 4, from length and the kinds of characters used. */
function strength(pw: string) {
  if (!pw) return 0
  let s = pw.length >= 10 ? 1 : 0
  if (pw.length >= 14) s++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++
  return Math.min(4, s)
}
const STRENGTH = [
  { label: "Too short", bar: "bg-red-500", text: "text-red-600" },
  { label: "Weak", bar: "bg-amber-500", text: "text-amber-700" },
  { label: "Fair", bar: "bg-amber-400", text: "text-amber-700" },
  { label: "Good", bar: "bg-emerald-500", text: "text-emerald-700" },
  { label: "Strong", bar: "bg-emerald-600", text: "text-emerald-700" },
]

export function ChangePassword({ orgSlug }: { orgSlug: string }) {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [message, setMessage] = useState("")
  const [done, setDone] = useState(false)
  const [pending, start] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")
    setDone(false)
    if (next !== confirm) {
      setMessage("The new passwords do not match")
      return
    }
    start(async () => {
      const res = await changePassword(orgSlug, current, next)
      if (res.ok) {
        setDone(true)
        setCurrent("")
        setNext("")
        setConfirm("")
      } else setMessage(res.message ?? "Something went wrong")
    })
  }

  const s = strength(next)
  const st = STRENGTH[next.length > 0 && next.length < 10 ? 0 : s]
  const mismatch = confirm.length > 0 && confirm !== next

  return (
    <form onSubmit={submit}>
      <div className="space-y-5 p-5 sm:max-w-lg">
        <PasswordField
          id="pw-current"
          label="Current password"
          icon={Lock}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
          autoComplete="current-password"
        />
        <PasswordField
          id="pw-new"
          label="New password"
          icon={LockKeyhole}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
          minLength={10}
          autoComplete="new-password"
          hint={
            <div className="mt-2">
              <div className="flex gap-1" aria-hidden>
                {[1, 2, 3, 4].map((n) => (
                  <span key={n} className={cn("h-1 flex-1 rounded-full", next && n <= Math.max(1, s) ? st.bar : "bg-page")} />
                ))}
              </div>
              <p className={cn("mt-1.5 text-xs", next ? st.text : "text-muted")}>{next ? st.label : "At least 10 characters"}</p>
            </div>
          }
        />
        <PasswordField
          id="pw-confirm"
          label="Confirm new password"
          icon={LockKeyhole}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
          autoComplete="new-password"
          hint={mismatch ? <p className="mt-1.5 text-xs text-red-600">Doesn&apos;t match the new password yet</p> : undefined}
        />
        {message && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>}
        {done && (
          <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> Password changed.
          </p>
        )}
      </div>
      <div className="flex justify-end border-t border-line bg-page/60 px-5 py-3.5">
        <button
          type="submit"
          disabled={pending}
          className="h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {pending ? "Saving…" : "Change password"}
        </button>
      </div>
    </form>
  )
}
