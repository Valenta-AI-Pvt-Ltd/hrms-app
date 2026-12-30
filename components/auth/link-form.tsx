"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { CheckCircle2, KeyRound, Lock } from "lucide-react"
import { primaryButtonClass } from "@/components/auth/auth-shell"
import { IconField, PasswordField } from "@/components/auth/fields"
import { acceptInvite } from "@/server/actions/invites"
import { checkLinkCode, sendLinkCode } from "@/server/actions/link-code"
import { resetPassword } from "@/server/actions/password-reset"

const MIN = 10
type Result = { ok: boolean; message?: string; ticket?: string }

/** What an invite link and a reset link open: a code sent to the person's email, then the new password. */
export function LinkForm({ kind, token, email, codeNeeded }: { kind: "invite" | "reset"; token: string; email: string; codeNeeded: boolean }) {
  const [step, setStep] = useState<"send" | "code" | "password" | "done">(codeNeeded ? "send" : "password")
  const [code, setCode] = useState("")
  const [ticket, setTicket] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  const run = (call: () => Promise<Result>, done: (r: Result) => void) => {
    setNote(null)
    start(async () => {
      const r = await call().catch((): Result => ({ ok: false, message: "Could not reach the server. Check your connection and try again." }))
      if (r.ok) done(r)
      else setNote({ ok: false, text: r.message ?? "Something went wrong. Please try again." })
    })
  }
  const send = () => run(() => sendLinkCode(kind, token), (r) => { setCode(""); setStep("code"); setNote({ ok: true, text: r.message ?? "Code sent" }) })
  const check = (e: React.FormEvent) => {
    e.preventDefault()
    run(() => checkLinkCode(kind, token, code), (r) => { setTicket(r.ticket ?? ""); setStep("password") })
  }
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < MIN) return setNote({ ok: false, text: `Password must be at least ${MIN} characters` })
    if (password !== confirm) return setNote({ ok: false, text: "Passwords do not match" })
    run(() => (kind === "invite" ? acceptInvite(token, password, ticket) : resetPassword(token, password, ticket)), () => setStep("done"))
  }

  if (step === "done") {
    return (
      <div className="space-y-5">
        <div role="status" className="flex items-start gap-3 rounded-xl bg-emerald-50 px-4 py-3.5 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 mt-px text-emerald-600" aria-hidden />
          <p>{kind === "invite" ? "Your password is set. You can now sign in with your work email." : "Your password is changed. Sign in with the new one."}</p>
        </div>
        <Link href="/login" className={`${primaryButtonClass} inline-flex items-center justify-center`}>Go to sign in</Link>
      </div>
    )
  }

  return (
    <>
      {codeNeeded && <p className="mb-4 text-sm font-medium text-muted">Step {step === "password" ? 2 : 1} of 2</p>}
      {note && (
        <div role={note.ok ? "status" : "alert"} className={`mb-5 rounded-lg border p-3 text-sm ${note.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{note.text}</div>
      )}
      {step === "send" && (
        <div className="space-y-5">
          <p className="text-[15px] text-ink">To check it is you, we will email a one-time code to <b className="break-all">{email}</b>.</p>
          <button type="button" onClick={send} disabled={pending} className={primaryButtonClass}>{pending ? "Sending…" : "Send code"}</button>
        </div>
      )}
      {step === "code" && (
        <form onSubmit={check} className="space-y-5">
          <IconField
            id="code" label="One-time code" icon={KeyRound} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" title="6 digits" required placeholder="6 digits"
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            hint={<p className="mt-1.5 text-xs text-muted">It works for 15 minutes. Check the spam folder if you cannot find it.</p>}
          />
          <button type="submit" disabled={pending || code.length !== 6} className={primaryButtonClass}>{pending ? "Please wait…" : "Continue"}</button>
          <button type="button" onClick={send} disabled={pending} className="block w-full text-center text-sm font-medium text-brand hover:underline disabled:opacity-60">Send a new code</button>
        </form>
      )}
      {step === "password" && (
        <form onSubmit={save} className="space-y-5">
          <PasswordField id="password" label="New password" icon={Lock} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={MIN} maxLength={72} placeholder={`At least ${MIN} characters`} />
          <PasswordField id="confirm" label="Confirm new password" icon={Lock} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required placeholder="Type it again" />
          <button type="submit" disabled={pending} className={primaryButtonClass}>{pending ? "Saving…" : kind === "invite" ? "Set password" : "Update password"}</button>
        </form>
      )}
    </>
  )
}
