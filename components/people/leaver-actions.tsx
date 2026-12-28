"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { RequiredMark } from "@/components/ui/required-mark"
import {
  offboardingPreview,
  offboardEmployee,
  rehireEmployee,
  type LeaverPreview,
  type LeaverResult,
} from "@/server/actions/leavers"

type Props = {
  orgSlug: string
  employeeId: string
  name: string
  hasLeft: boolean
  exitDate: string | null
  today: string // YYYY-MM-DD in the workspace's time zone
}

const input = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"

/** "Mark as left" with a preview of everything it will change, or "Rehire" for a former employee. */
export function LeaverActions({ orgSlug, employeeId, name, hasLeft, exitDate, today }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(today)
  const [managerId, setManagerId] = useState("")
  const [preview, setPreview] = useState<LeaverPreview | null>(null)
  const [result, setResult] = useState<LeaverResult | null>(null)
  const [pending, start] = useTransition()

  useEffect(() => {
    if (!open || hasLeft) return
    let live = true
    offboardingPreview(orgSlug, employeeId, date).then((p) => { if (live) setPreview(p) })
    return () => { live = false }
  }, [open, hasLeft, orgSlug, employeeId, date])

  function finish(r: LeaverResult) {
    setResult(r)
    if (r.ok) {
      setOpen(false)
      router.refresh()
    }
  }

  if (hasLeft) {
    return (
      <div className="space-y-2 text-sm">
        <p className="text-muted">Left{exitDate ? ` on ${exitDate}` : ""}. Sign-in is switched off.</p>
        {result && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-green-700" : "text-red-600"}>{result.message}</p>}
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (confirm(`Rehire ${name}? They become active and can sign in again, using a seat.`))
              start(async () => finish(await rehireEmployee(orgSlug, employeeId)))
          }}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          Rehire
        </button>
      </div>
    )
  }

  if (!open) {
    return (
      <div className="space-y-2 text-sm">
        {result && <p role="status" className={result.ok ? "text-green-700" : "text-red-600"}>{result.message}</p>}
        <button
          type="button"
          onClick={() => { setOpen(true); setResult(null) }}
          className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
        >
          Mark as left
        </button>
      </div>
    )
  }

  const p = preview?.ok ? preview : null
  const needsManager = !!p && p.reports.length > 0

  return (
    <form
      className="space-y-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => finish(await offboardEmployee(orgSlug, employeeId, { exitDate: date, newManagerId: managerId || null })))
      }}
    >
      <label className="block text-xs text-gray-600">
        Last day (today or earlier)<RequiredMark />
        <input type="date" required max={today} value={date} onChange={(e) => setDate(e.target.value)} className={input} />
      </label>

      {preview && !preview.ok && <p role="alert" className="text-red-600">{preview.message}</p>}
      {!preview && <p className="text-muted">Checking what will change…</p>}

      {p && (
        <div className="rounded-lg bg-page p-3">
          <p className="font-medium text-ink">This will:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink">
            <li>switch off {p.name}&apos;s sign-in at once and free their seat</li>
            {p.reports.length > 0 && (
              <li>move {p.reports.length} direct report{p.reports.length === 1 ? "" : "s"} ({p.reports.map((r) => r.name).join(", ")}) to the new manager, with their pending requests</li>
            )}
            {p.pendingLeave > 0 && <li>cancel {p.pendingLeave} pending leave request{p.pendingLeave === 1 ? "" : "s"}</li>}
            {p.futureLeave > 0 && <li>cancel {p.futureLeave} approved leave request{p.futureLeave === 1 ? "" : "s"} after the last day and return the days</li>}
            {p.shortenedLeave > 0 && <li>cut {p.shortenedLeave} approved leave request{p.shortenedLeave === 1 ? "" : "s"} at the last day</li>}
            {p.invites > 0 && <li>stop {p.invites} unused invite link{p.invites === 1 ? "" : "s"} working</li>}
            <li>keep their history: past leave, attendance and timesheets</li>
          </ul>
        </div>
      )}

      {needsManager && (
        <label className="block text-xs text-gray-600">
          New manager for the direct reports<RequiredMark />
          <select required value={managerId} onChange={(e) => setManagerId(e.target.value)} className={input}>
            <option value="">Choose…</option>
            {p.managers.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
      )}

      {result && !result.ok && <p role="alert" className="text-red-600">{result.message}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || !p || (needsManager && !managerId)}
          className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {pending ? "Saving…" : `Mark ${p?.name ?? name} as left`}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 text-sm text-gray-600">Cancel</button>
      </div>
    </form>
  )
}
