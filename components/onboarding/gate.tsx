"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { startOtpAction, verifyOtpAction } from "@/server/actions/joiner-form"

/** The code gate: the candidate asks for a one-time code, then types it to open the form. */
export function Gate({ token, name, email }: { token: string; name: string; email: string }) {
  const router = useRouter()
  const { pending, message, run } = useRun()
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState("")

  // Dev helper: with no mailer the server returns the code in the message, so log it to the console.
  const askCode = () => startOtpAction(token).then((res) => { console.log("[onboarding] OTP →", res.message); return res })

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-line bg-white p-8">
      <h1 className="text-xl font-semibold text-ink">Hi {name}, welcome aboard</h1>
      <p className="mt-2 text-sm text-muted">To keep your details private, we send a one-time code to your email{email ? <> ({email})</> : null}.</p>

      {!sent ? (
        <button type="button" disabled={pending} onClick={() => run(askCode, () => setSent(true))} className={`${mainBtn} mt-6 w-full`}>{pending ? "Sending…" : "Email me a code"}</button>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); run(() => verifyOtpAction(token, code), () => router.refresh()) }} className="mt-6 space-y-4">
          <label className="block text-[13px] font-semibold text-ink">Enter the 6-digit code
            <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" className={`${fieldCls} tracking-[0.3em]`} />
          </label>
          <button type="submit" disabled={pending || code.length < 4} className={`${mainBtn} w-full`}>{pending ? "Checking…" : "Open my form"}</button>
          <button type="button" disabled={pending} onClick={() => run(askCode)} className={`${plainBtn} w-full`}>Send a new code</button>
        </form>
      )}

      <div className="mt-4"><RunMessage message={message} onlyErrors={sent} /></div>
    </div>
  )
}
