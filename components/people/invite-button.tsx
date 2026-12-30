"use client"

import { useState } from "react"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { createInvite } from "@/server/actions/invites"
import { sendResetFor } from "@/server/actions/password-reset"

const btn = "rounded-lg border border-brand bg-brand-tint px-4 py-2 font-medium text-brand-dark disabled:opacity-50"

/** Emails an invite to someone without a password, or a reset link to someone who has one. */
export function InviteButton({ orgSlug, employeeId, hasPassword }: { orgSlug: string; employeeId: string; hasPassword: boolean }) {
  const { pending, message, run } = useRun()
  const [link, setLink] = useState("")
  const [copied, setCopied] = useState("")

  if (hasPassword) {
    return (
      <div className="space-y-2 text-sm">
        <p className="text-muted">They can sign in. If they forgot their password, email them a link to set a new one.</p>
        <button type="button" onClick={() => run(() => sendResetFor(orgSlug, employeeId))} disabled={pending} className={btn}>{pending ? "Sending…" : "Send password reset link"}</button>
        <RunMessage message={message} />
      </div>
    )
  }

  const invite = () => {
    setCopied("")
    run(async () => {
      const r = await createInvite(orgSlug, employeeId)
      if (r.link) setLink(r.link)
      return r
    })
  }
  const copy = () => navigator.clipboard.writeText(link).then(() => setCopied("Copied"), () => setCopied("Could not copy. Select the link and copy it by hand."))

  return (
    <div className="space-y-2 text-sm">
      <button type="button" onClick={invite} disabled={pending} className={btn}>{pending ? "Sending…" : link ? "Send a new invite" : "Invite to sign in"}</button>
      <RunMessage message={message} />
      {link && (
        <div className="space-y-1">
          <input readOnly aria-label="Invite link" value={link} onFocus={(e) => e.target.select()} className="w-full rounded-lg border bg-white px-3 py-2 text-xs" />
          <div className="flex items-center gap-3">
            <button type="button" onClick={copy} className="text-brand underline">Copy link</button>
            {copied && <span role="status" className="text-muted">{copied}</span>}
          </div>
          <p className="text-muted">Works once, for 7 days. You can also send this link yourself.</p>
        </div>
      )}
    </div>
  )
}
