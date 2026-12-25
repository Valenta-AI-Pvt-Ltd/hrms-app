"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArrowRight, Check, Eye, Hourglass, UserRoundPen, X } from "lucide-react"
import { approveProfileRequest, rejectProfileRequest, withdrawMyProfileRequest } from "@/server/actions/profile-requests"
import { showRequestPayment } from "@/server/actions/payment"
import { Avatar } from "@/components/ui/avatar"
import type { ProfileRequestRow } from "@/server/profile-requests"

const FAILED = "Could not reach the server. Check your connection and try again."
const btn = "inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold disabled:opacity-60 [&>svg]:h-3.5 [&>svg]:w-3.5"
export const cardCls = "overflow-hidden rounded-2xl border border-line bg-white"

/** For HR: what each employee wants to change, old next to new. Decided one by one on purpose. */
export function ProfileRequests({ rows, orgSlug }: { rows: ProfileRequestRow[]; orgSlug: string }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <section aria-label="Profile changes" className="space-y-3">
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`rounded-xl border px-4 py-2.5 text-sm ${message.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>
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
  const lines = [...r.lines, ...(full ?? r.paymentLines)]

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
    <article aria-label={`Profile changes from ${r.name}`} className={cardCls}>
      <RequestHead orgSlug={orgSlug} employeeId={r.employeeId} name={r.name} image={r.image} code={r.code} sentOn={r.sentOn} kind="Profile changes" icon={UserRoundPen} tone="bg-sky-50 text-sky-700" />

      <div className="space-y-2.5 p-4 sm:px-5">
        {lines.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 px-4 py-3 text-sm text-muted">No changed details to show. Open the profile to check what was asked.</p>
        ) : (
          <>
            <p className="hidden grid-cols-[11rem_minmax(0,1fr)_1.5rem_minmax(0,1fr)] gap-3 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted sm:grid" aria-hidden>
              <span>Detail</span><span>Now</span><span /><span>Asked for</span>
            </p>
            <dl className="space-y-2">
              {lines.map((l, i) => (
                <div key={i} className="grid items-stretch gap-2 rounded-xl border border-line p-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_1.5rem_minmax(0,1fr)] sm:gap-3">
                  <dt className="self-center px-1 font-semibold text-ink">{l.label}</dt>
                  <dd className="whitespace-pre-line break-words rounded-lg bg-page px-3 py-2 text-muted">
                    <span className="mr-1 text-[11px] font-semibold uppercase text-muted sm:hidden">Now</span>
                    <span className="sr-only">Now: </span>
                    {l.from || <span className="italic">Empty</span>}
                  </dd>
                  <ArrowRight className="hidden h-4 w-4 self-center justify-self-center text-muted sm:block" aria-hidden />
                  <dd className="whitespace-pre-line break-words rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-900">
                    <span className="mr-1 text-[11px] font-semibold uppercase text-emerald-700 sm:hidden">New</span>
                    <span className="sr-only">New: </span>
                    {l.to || <span className="font-normal italic">Empty</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>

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
            className={`${btn} mr-auto border border-line bg-white text-ink hover:border-brand hover:text-brand`}
          >
            <Eye className="h-4 w-4" aria-hidden /> Show full numbers
          </button>
        )}
      </DecisionBar>
    </article>
  )
}

/** The top of a request: whose it is, what kind, and when it was sent. */
export function RequestHead({ orgSlug, employeeId, name, image, code, sentOn, kind, icon: Icon, tone }: {
  orgSlug: string
  employeeId: string
  name: string
  image: string | null
  code: string
  sentOn: string
  kind: string
  icon: React.ComponentType<{ className?: string }>
  tone: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3.5 sm:px-5">
      <Avatar name={name} image={image} className="h-10 w-10 text-[13px]" />
      <div className="min-w-0 flex-1">
        <Link href={`/${orgSlug}/people/${employeeId}`} className="text-[15px] font-semibold text-ink hover:underline">
          {name}
        </Link>
        <p className="text-xs text-muted">#{code} · <span className="whitespace-nowrap">sent {sentOn}</span></p>
      </div>
      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {kind}
      </span>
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
    <div className="border-t border-line bg-page/40 px-4 py-3 sm:px-5">
      {mine ? (
        <p className="flex items-center gap-2 text-sm text-muted"><Hourglass className="h-4 w-4" aria-hidden />This is your own request. Another HR person must decide on it.</p>
      ) : rejecting ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            aria-label="Reason for rejecting"
            autoFocus
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why? The employee will see this."
            className="h-9 min-w-0 flex-1 rounded-full border border-gray-300 bg-white px-4 text-sm text-ink focus:border-red-300 focus:outline-none focus:ring-2 focus:ring-red-100"
          />
          <button
            type="button"
            disabled={pending || reason.trim().length < 3}
            onClick={() => onReject(reason)}
            className={`${btn} bg-red-600 text-white hover:bg-red-700`}
          >
            <X className="h-4 w-4" aria-hidden /> {pending ? "Working…" : "Reject request"}
          </button>
          <button type="button" disabled={pending} onClick={() => setRejecting(false)} className={`${btn} border border-line bg-white text-ink hover:bg-page`}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {children}
          {!children && <span className="mr-auto hidden text-xs text-muted sm:block">Approve to apply it, or reject with a reason the employee will see</span>}
          <button type="button" disabled={pending} onClick={() => setRejecting(true)} className={`${btn} border border-red-200 bg-white text-red-700 hover:bg-red-50`}>
            <X className="h-4 w-4" aria-hidden /> Reject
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
