"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react"
import { AuthShell, primaryButtonClass } from "@/components/auth/auth-shell"
import { IconField } from "@/components/auth/fields"
import { requestPasswordReset } from "@/server/actions/password-reset"

/** Step 1 of password reset: the person gives their work email and gets a one-time link by email. */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    start(async () => {
      const res = await requestPasswordReset(email).catch(() => ({ ok: false, message: "Something went wrong. Please try again." }))
      if (res.ok) setSent(res.message)
      else setError(res.message)
    })
  }

  return (
    <AuthShell>
      <Link href="/login" className="inline-flex items-center gap-1.5 mb-6 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to sign in
      </Link>

      <div className="mb-6">
        <h2 className="text-[30px] font-bold tracking-tight text-ink">Forgot your password?</h2>
        <p className="text-[15px] text-muted mt-2">Enter your work email and we&apos;ll send you a link to set a new password.</p>
      </div>

      {sent ? (
        <div role="status" className="flex items-start gap-3 rounded-xl bg-emerald-50 px-4 py-3.5 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 mt-px text-emerald-600" aria-hidden />
          <div className="space-y-2">
            <p>{sent}</p>
            <p className="text-emerald-800">Nothing arrived? Check your spam folder, or <button type="button" onClick={() => setSent(null)} className="font-semibold underline underline-offset-2">try again</button>.</p>
          </div>
        </div>
      ) : (
        <>
          {error && <div role="alert" className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}
          <form onSubmit={submit} className="space-y-5">
            <IconField
              id="email"
              label="Work email"
              icon={Mail}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="you@company.com"
            />
            <button type="submit" disabled={pending} className={primaryButtonClass}>
              {pending ? "Sending…" : "Send reset link"}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  )
}
