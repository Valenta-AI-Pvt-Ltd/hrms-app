"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArrowRight, Check, Eye, Hourglass } from "lucide-react"
import { approveProfileRequest, rejectProfileRequest, withdrawMyProfileRequest } from "@/server/actions/profile-requests"
import { showRequestPayment } from "@/server/actions/payment"
import { Avatar } from "@/components/ui/avatar"
import type { ProfileRequestRow } from "@/server/profile-requests"

const FAILED = "Could not reach the server. Check your connection and try again."
const btn = "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold disabled:opacity-60"

/** For HR: what each employee wants to change, old next to new. Decided one by one on purpose. */
export function ProfileRequests({ rows, orgSlug }: { rows: ProfileRequestRow[]; orgSlug: string }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <section aria-label="Profile changes" className="space-y-3">
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
      {rows.map((r) => (
        <RequestCard key={`${r.id}:${r.version}`} row={r} orgSlug={orgSlug} onDone={setMessage} />
      ))}
    </section>
  )
}

function RequestCard({ row: r, orgSlug, onDone }: { row: ProfileRequestRow; orgSlug: string; onDone: (m: { ok: boolean; text: string }) => void }) {
  const [pending, start] = useTransition()
  const [full, setFull] = useState<ProfileRequestRow["lines"] | null>(null)
  const target = { id: r.id, version: r.version }

  const showNumbers = () =>
    start(async () => {
      const res = await showRequestPayment(orgSlug, r.id).catch(() => ({ ok: false as const, message: FAILED }))
      if (res.ok) setFull(res.lines)
      else onDone({ ok: false, text: `${r.name}: ${res.message}` })
    })

  const run = (action: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const res = await action().catch(() => ({ ok: false, message: FAILED }))
      onDone({ ok: res.ok, text: `${r.name}: ${res.message ?? "Something went wrong"}` })
    })

  return (
    <article aria-label={`Profile changes from ${r.name}`} className="rounded-xl border border-line bg-white">
      <RequestHead orgSlug={orgSlug} employeeId={r.employeeId} name={r.name} image={r.image} line={`${r.code} · Profile changes · sent ${r.sentOn}`} />

      <dl className="divide-y divide-line px-4">
        {[...r.lines, ...(full ?? r.paymentLines)].map((l, i) => (
          <div key={i} className="grid gap-x-4 gap-y-1 py-3 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_1rem_minmax(0,1fr)]">
            <dt className="font-medium text-muted">{l.label}</dt>
            <dd className="whitespace-pre-line break-words text-muted">
              <span className="sr-only">Now: </span>
              {l.from || "Empty"}
            </dd>
            <ArrowRight className="hidden h-4 w-4 text-gray-400 sm:block" aria-hidden />
            <dd className="whitespace-pre-line break-words font-medium text-ink">
              <span className="sr-only">New: </span>
              {l.to || "Empty"}
            </dd>
          </div>
        ))}
      </dl>

      <DecisionBar
        mine={r.mine}
        pending={pending}
        onApprove={() => run(() => approveProfileRequest(orgSlug, target))}
        onReject={(reason) => run(() => rejectProfileRequest(orgSlug, target, reason))}
      >
        {r.paymentLines.length > 0 && !full && (
          <button
            type="button"
            disabled={pending}
            onClick={showNumbers}
            title="This is recorded"
            className={`${btn} mr-auto border border-gray-300 bg-white text-ink hover:bg-page`}
          >
            <Eye className="h-4 w-4" aria-hidden /> Show full numbers
          </button>
        )}
      </DecisionBar>
    </article>
  )
}

/** The top of a request: whose it is and what. */
export function RequestHead({ orgSlug, employeeId, name, image, line }: { orgSlug: string; employeeId: string; name: string; image: string | null; line: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3">
      <Avatar name={name} image={image} className="h-10 w-10 text-[13px]" />
      <div className="min-w-0 flex-1">
        <Link href={`/${orgSlug}/people/${employeeId}`} className="text-sm font-semibold text-ink hover:underline">
          {name}
        </Link>
        <p className="text-xs text-muted">{line}</p>
      </div>
    </div>
  )
}

/** Approve, or reject with a reason. Nobody decides on their own request. */
export function DecisionBar({
  mine,
  pending,
  onApprove,
  onReject,
  children,
}: {
  mine: boolean
  pending: boolean
  onApprove: () => void
  onReject: (reason: string) => void
  children?: React.ReactNode
}) {
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState("")
  return (
    <div className="border-t border-line px-4 py-3">
      {mine ? (
        <p className="text-sm text-muted">This is your own request. Another HR person must decide on it.</p>
      ) : rejecting ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            aria-label="Reason for rejecting"
            autoFocus
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why? The employee will see this."
            className="h-10 min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"
          />
          <button
            type="button"
            disabled={pending || reason.trim().length < 3}
            onClick={() => onReject(reason)}
            className={`${btn} bg-red-600 text-white hover:bg-red-700`}
          >
            {pending ? "Working…" : "Reject request"}
          </button>
          <button type="button" disabled={pending} onClick={() => setRejecting(false)} className={`${btn} border border-gray-300 bg-white text-ink hover:bg-page`}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          {children}
          <button type="button" disabled={pending} onClick={() => setRejecting(true)} className={`${btn} border border-red-200 bg-white text-red-700 hover:bg-red-50`}>
            Reject
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onApprove}
            className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}
          >
            <Check className="h-4 w-4" aria-hidden /> {pending ? "Working…" : "Approve"}
          </button>
        </div>
      )}
    </div>
  )
}

/** On the profile: what is waiting for HR. The employee can take it back, HR can go and decide. */
export function WaitingForHr({ orgSlug, labels, isSelf }: { orgSlug: string; labels: string[]; isSelf: boolean }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState("")

  const takeBack = () =>
    start(async () => {
      setError("")
      const res = await withdrawMyProfileRequest(orgSlug).catch(() => ({ ok: false, message: FAILED }))
      if (!res.ok) setError(res.message ?? "Something went wrong")
    })

  return (
    <div role="note" className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-900">
      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-white text-amber-700 ring-1 ring-amber-200" aria-hidden><Hourglass className="h-5 w-5" /></span>
      <p className="min-w-0 flex-1">
        <span className="block font-semibold">{isSelf ? "Waiting for HR approval" : "Asked to change"}</span>
        <span className="mt-1 flex flex-wrap gap-1.5">{labels.map((l) => <span key={l} className="whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">{l}</span>)}</span>
        {error && (
          <span role="alert" className="block text-red-700">
            {error}
          </span>
        )}
      </p>
      {isSelf ? (
        <button
          type="button"
          disabled={pending}
          onClick={takeBack}
          className="h-9 w-full rounded-full border border-amber-300 bg-white px-4 font-semibold hover:bg-amber-100 disabled:opacity-60 sm:w-auto"
        >
          {pending ? "Withdrawing…" : "Withdraw request"}
        </button>
      ) : (
        <Link
          href={`/${orgSlug}/people/approvals?type=Profile`}
          className="inline-flex h-9 items-center rounded-full border border-amber-300 bg-white px-4 font-semibold hover:bg-amber-100"
        >
          Review
        </Link>
      )}
    </div>
  )
}
