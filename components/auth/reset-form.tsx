"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { CheckCircle2, Lock } from "lucide-react"
import { primaryButtonClass } from "@/components/auth/auth-shell"
import { PasswordField } from "@/components/auth/fields"
import { resetPassword } from "@/server/actions/password-reset"

const MIN = 10

/** The new password and its confirmation, sent with the reset link's token. */
export function ResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [pending, start] = useTransition()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password.length < MIN) return setError(`Password must be at least ${MIN} characters`)
    if (password !== confirm) return setError("Passwords do not match")
    start(async () => {
      const res = await resetPassword(token, password).catch(() => ({ ok: false, message: "Something went wrong. Please try again." }))
      if (res.ok) setDone(true)
      else setError(res.message ?? "Something went wrong. Please try again.")
    })
  }

  if (done) {
    return (
      <div className="space-y-5">
        <div role="status" className="flex items-start gap-3 rounded-xl bg-emerald-50 px-4 py-3.5 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 mt-px text-emerald-600" aria-hidden />
          <p>Your password is changed. Sign in with the new one.</p>
        </div>
        <Link href="/login" className={`${primaryButtonClass} inline-flex items-center justify-center`}>Go to sign in</Link>
      </div>
    )
  }

  return (
    <>
      {error && <div role="alert" className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}
      <form onSubmit={submit} className="space-y-5">
        <PasswordField id="password" label="New password" icon={Lock} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={MIN} maxLength={72} placeholder={`At least ${MIN} characters`} />
        <PasswordField id="confirm" label="Confirm new password" icon={Lock} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required placeholder="Type it again" />
        <button type="submit" disabled={pending} className={primaryButtonClass}>{pending ? "Saving…" : "Update password"}</button>
      </form>
    </>
  )
}
