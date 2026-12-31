"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Check, CheckCircle2, KeyRound, Lock, LockKeyhole } from "lucide-react"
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
  const [done, setDone] = useState<false | { others: number }>(false)
  const router = useRouter()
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
        setDone({ others: res.others ?? 0 })
        router.refresh() // the list of signed-in devices changed
        setCurrent("")
        setNext("")
        setConfirm("")
      } else setMessage(res.message ?? "Something went wrong")
    })
  }

  const s = strength(next)
  const st = STRENGTH[next.length > 0 && next.length < 10 ? 0 : s]
  const mismatch = confirm.length > 0 && confirm !== next

  const checks: [string, boolean][] = [
    ["At least 10 characters", next.length >= 10],
    ["Upper and lower case letters", /[A-Z]/.test(next) && /[a-z]/.test(next)],
    ["A number", /\d/.test(next)],
    ["A symbol, like ! or #", /[^A-Za-z0-9]/.test(next)],
    ["Both new passwords match", !!confirm && confirm === next],
  ]

  return (
    <form onSubmit={submit}>
      <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="space-y-5">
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
                    <span key={n} className={cn("h-1.5 flex-1 rounded-full transition-colors", next && n <= Math.max(1, s) ? st.bar : "bg-page")} />
                  ))}
                </div>
                <p className={cn("mt-1.5 text-xs font-medium", next ? st.text : "text-muted")}>{next ? st.label : "At least 10 characters"}</p>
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
          {message && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>}
          {done && (
            <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" aria-hidden /> Password changed.{done.others > 0 && ` ${done.others} other ${done.others === 1 ? "device was" : "devices were"} signed out.`}
            </p>
          )}
        </div>

        <div className="h-fit rounded-2xl bg-page/70 p-4">
          <p className="text-[13px] font-semibold text-ink">Your new password needs</p>
          <ul className="mt-3 space-y-2.5" aria-label="Password checklist">
            {checks.map(([label, ok]) => (
              <li key={label} className={cn("flex items-center gap-2.5 text-[13px] transition-colors", ok ? "text-ink" : "text-muted")}>
                <span className={cn("flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full transition-colors", ok ? "bg-emerald-500 text-white" : "bg-white text-gray-300 ring-1 ring-line")} aria-hidden>
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                {label}
                <span className="sr-only">{ok ? ": done" : ": not yet"}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-line bg-page/50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="text-xs text-muted">You stay signed in on this device after changing it.</p>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          <KeyRound className="h-4 w-4" aria-hidden /> {pending ? "Saving…" : "Change password"}
        </button>
      </div>
    </form>
  )
}
